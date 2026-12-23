import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { test, expect, dateInput, dismiss, navigate, openForm, submitEntry, synced } from './fixtures';

const cases: { kind: string; label: string; fields: Record<string, string>; selects?: Record<string, string>; expected: Record<string, unknown> }[] = [
  { kind: 'bottle', label: 'Bottle feed', fields: { 'Amount (ml)': '125.5' }, selects: { 'Milk type': 'Formula' }, expected: { amountMl: 125.5, category: 'Formula' } },
  { kind: 'nursing', label: 'Breastfeeding', fields: { 'Left (minutes)': '10.5', 'Right (minutes)': '5.25' }, expected: { durationMs: 945000, leftMs: 630000, rightMs: 315000 } },
  { kind: 'diaper', label: 'Diaper change', fields: {}, selects: { 'Diaper type': 'Both' }, expected: { category: 'Both' } },
  { kind: 'sleep', label: 'Sleep', fields: { 'Duration (minutes)': '90.5' }, expected: { durationMs: 5430000 } },
  { kind: 'tummy', label: 'Tummy time', fields: { 'Duration (minutes)': '7.5' }, expected: { durationMs: 450000 } },
  { kind: 'pumping', label: 'Pumping', fields: { 'Amount (ml)': '80.5' }, expected: { amountMl: 80.5 } },
  { kind: 'solids', label: 'Solid foods', fields: { Food: 'Banana & avocado' }, expected: { title: 'Banana & avocado' } },
  { kind: 'activity', label: 'Activity', fields: { Title: 'Mat play', 'Duration (minutes)': '12' }, selects: { 'Activity type': 'Tummy time' }, expected: { title: 'Mat play', category: 'Tummy time', durationMs: 720000 } },
  { kind: 'growth', label: 'Growth', fields: { 'Weight (kg)': '5.45', 'Length (cm)': '59.5', 'Head circumference (cm)': '39.2' }, expected: { weightKg: 5.45, lengthCm: 59.5, headCm: 39.2 } },
  { kind: 'temperature', label: 'Temperature', fields: { 'Temperature (°C)': '37.4' }, expected: { temperatureC: 37.4 } },
  { kind: 'medicine', label: 'Medicine', fields: { 'Medicine name': 'Synthetic medicine', Dose: '2.5' }, selects: { Unit: 'ml' }, expected: { title: 'Synthetic medicine', dose: 2.5, doseUnit: 'ml' } },
  { kind: 'vaccine', label: 'Vaccine', fields: { 'Vaccine name': 'Synthetic vaccine' }, expected: { title: 'Synthetic vaccine' } },
  { kind: 'milestone', label: 'Milestone', fields: { Title: 'First smile' }, expected: { title: 'First smile' } },
  { kind: 'journal', label: 'Journal', fields: { Title: 'A little day' }, expected: { title: 'A little day' } },
];
async function fill(page: Page, fields: Record<string, string>, selects: Record<string, string> = {}) {
  for (const [label, value] of Object.entries(fields)) await page.locator('.dialog').getByLabel(label, { exact: true }).fill(value);
  for (const [label, value] of Object.entries(selects)) await page.locator('.dialog').getByRole('combobox', { name: label, exact: true }).selectOption(value);
}
for (const scenario of cases) {
  test(`${scenario.label}: create, persist, backdate, filter, edit, delete and undo`, async ({ app, account }) => {
    await openForm(app, scenario.label);
    await fill(app, scenario.fields, scenario.selects);
    await app.locator('.dialog').getByLabel('When', { exact: true }).fill(dateInput(1));
    await app.locator('.dialog').getByLabel('Notes (optional)', { exact: true }).fill('Synthetic notes\nSecond line <not markup>');
    await submitEntry(app);
    const records = await account.pb.collection('entries').getFullList();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ ...scenario.expected, kind: scenario.kind, note: 'Synthetic notes\nSecond line <not markup>' });
    expect(Date.parse(records[0].time)).toBe(Date.parse(dateInput(1)));
    const id = records[0].id;
    await app.reload(); await synced(app);
    await navigate(app, 'Logs');
    await app.getByLabel('Log date', { exact: true }).fill(dateInput(1).split('T')[0]);
    await app.getByRole('combobox', { name: 'Show', exact: true }).selectOption(scenario.kind);
    await expect(app.locator('.logs li')).toHaveCount(1);
    await app.locator('.logs li ion-item').click();
    await expect(app.locator('.dialog').getByRole('textbox', { name: 'Notes (optional)', exact: true })).toHaveValue('Synthetic notes\nSecond line <not markup>');
    await app.locator('.dialog').getByRole('textbox', { name: 'Notes (optional)', exact: true }).fill('Corrected note');
    await submitEntry(app);
    expect((await account.pb.collection('entries').getOne(id)).note).toBe('Corrected note');
    await app.getByRole('button', { name: 'Undo', exact: true }).click(); await synced(app);
    expect((await account.pb.collection('entries').getOne(id)).note).toContain('Second line');
    await app.locator('.logs li ion-item').click();
    app.once('dialog', dialog => dialog.accept());
    await app.locator('.dialog').getByRole('button', { name: 'Delete record', exact: true }).click();
    await expect(app.getByRole('dialog')).not.toBeVisible(); await synced(app);
    expect(await account.pb.collection('entries').getFullList()).toHaveLength(0);
    await app.getByRole('button', { name: 'Undo', exact: true }).click(); await synced(app);
    expect((await account.pb.collection('entries').getOne(id)).kind).toBe(scenario.kind);
  });
}

test('fast bottle/diaper actions, presets, notes, ounces and validation', async ({ app, account }) => {
  await app.getByRole('button', { name: '120 ml', exact: true }).click();
  await app.getByText('Milk type & notes', { exact: true }).click();
  await app.getByRole('combobox', { name: 'Milk type', exact: true }).selectOption('Formula');
  await app.getByLabel('Notes', { exact: true }).fill('Night feed');
  await app.getByRole('button', { name: 'Save 120 ml feed', exact: true }).click(); await synced(app);
  expect((await account.pb.collection('entries').getFullList())[0]).toMatchObject({ amountMl: 120, category: 'Formula', note: 'Night feed' });
  await dismiss(app);
  await app.getByText('Milk type & notes', { exact: true }).click();
  await app.getByRole('button', { name: 'fl oz', exact: true }).click();
  await app.getByRole('button', { name: '4 fl oz', exact: true }).click();
  await app.getByRole('button', { name: 'Save 4 fl oz feed', exact: true }).click(); await synced(app);
  const bottles = await account.pb.collection('entries').getFullList({ filter: 'kind = "bottle"' });
  expect(bottles.find(e => e.amountMl !== 120)?.amountMl).toBeCloseTo(118.29411825, 6);
  await app.getByLabel('Amount', { exact: true }).fill('0');
  await app.getByRole('button', { name: 'Save 0 fl oz feed', exact: true }).click();
  expect(await app.getByLabel('Amount', { exact: true }).evaluate(e => (e as HTMLInputElement).validity.valid)).toBe(false);
  expect(await account.pb.collection('entries').getFullList()).toHaveLength(2);
  for (const type of ['Wet', 'Dirty', 'Both']) {
    await dismiss(app);
    await app.getByRole('button', { name: type, exact: true }).click(); await synced(app);
  }
  expect((await account.pb.collection('entries').getFullList({ filter: 'kind = "diaper"' })).map(e => e.category).sort()).toEqual(['Both', 'Dirty', 'Wet']);
  await expect(app.locator('.diaper-last strong')).toHaveText(['0 min ago', '0 min ago']);
  expect(await app.locator('.diaper-actions ion-button').evaluateAll(buttons => buttons.map(b => b.querySelectorAll('svg').length))).toEqual([1, 1, 2]);
});

test('quick feed remembers the latest bottle per baby, reload and unit change', async ({ app, account }) => {
  const amount = app.getByLabel('Amount', { exact: true });
  await amount.fill('135');
  await app.getByRole('button', { name: 'Save 135 ml feed', exact: true }).click(); await synced(app);
  await app.reload(); await synced(app);
  await expect(amount).toHaveValue('135');

  const second = await account.pb.collection('babies').create({ name: 'Second baby', birthday: '2026-01-01 00:00:00Z', owner: account.user });
  await app.evaluate(() => window.dispatchEvent(new Event('focus')));
  await navigate(app, 'More');
  const select = app.getByRole('combobox', { name: 'Current baby', exact: true });
  await expect(select).toContainText('Second baby');
  await select.selectOption(second.id);
  await navigate(app, 'Home');
  await expect(amount).toHaveValue('90');
  await amount.fill('75');
  await app.getByRole('button', { name: 'Save 75 ml feed', exact: true }).click(); await synced(app);
  await navigate(app, 'More'); await select.selectOption(account.baby);
  await navigate(app, 'Home'); await expect(amount).toHaveValue('135');
  await app.getByRole('button', { name: 'fl oz', exact: true }).click();
  await expect(amount).toHaveValue('4.56');
  await app.getByRole('button', { name: 'Save 4.56 fl oz feed', exact: true }).click(); await synced(app);
  expect((await account.pb.collection('entries').getFullList({ sort: '-time' }))[0].amountMl).toBe(135);
  await dismiss(app);
  await app.getByRole('button', { name: 'ml', exact: true }).click();
  await expect(amount).toHaveValue('135');

  await amount.fill('140');
  await account.pb.collection('entries').create({ baby: account.baby, author: account.user, kind: 'bottle', amountMl: 160, category: 'Formula', time: new Date().toISOString() });
  await app.evaluate(() => window.dispatchEvent(new Event('focus')));
  await navigate(app, 'Logs');
  await expect(app.locator('.logs li').filter({ hasText: '160 ml bottle' })).toBeVisible();
  await navigate(app, 'Home'); await expect(amount).toHaveValue('140');
});

test('quick pumping can be enabled, saved, undone, reloaded and disabled', async ({ app, account }) => {
  await expect(app.getByLabel('Pumping amount (ml)', { exact: true })).toHaveCount(0);
  await app.getByRole('button', { name: 'Customize', exact: true }).click();
  await app.locator('.dialog').getByRole('checkbox', { name: 'Pumping', exact: true }).check();
  await app.getByRole('button', { name: 'Save quick actions', exact: true }).click();
  await expect(app.getByRole('dialog')).not.toBeVisible();
  const amount = app.getByLabel('Pumping amount (ml)', { exact: true });
  await amount.fill('80.5');
  await expect(amount).toHaveValue('80.5');
  await app.getByRole('button', { name: 'Save pumping', exact: true }).click(); await synced(app);
  expect((await account.pb.collection('entries').getFullList())[0]).toMatchObject({ kind: 'pumping', amountMl: 80.5, baby: account.baby });
  await app.getByRole('button', { name: 'Undo', exact: true }).click(); await synced(app);
  expect(await account.pb.collection('entries').getFullList()).toHaveLength(0);
  await amount.fill('95');
  await app.getByRole('button', { name: 'Save pumping', exact: true }).click(); await synced(app);
  await app.reload(); await synced(app);
  await expect(amount).toHaveValue('95');
  await dismiss(app);
  await app.getByRole('button', { name: 'fl oz', exact: true }).click();
  await expect(app.getByLabel('Pumping amount (fl oz)', { exact: true })).toHaveValue('3.21');
  await app.getByRole('button', { name: 'Save pumping', exact: true }).click(); await synced(app);
  const pumped = await account.pb.collection('entries').getFullList({ filter: 'kind = "pumping"' });
  expect(pumped).toHaveLength(2);
  expect(pumped.every(entry => entry.amountMl === 95)).toBe(true);
  await dismiss(app);
  await app.getByRole('button', { name: 'ml', exact: true }).click();
  await app.getByRole('button', { name: 'Customize', exact: true }).click();
  await app.locator('.dialog').getByRole('checkbox', { name: 'Pumping', exact: true }).uncheck();
  await app.getByRole('button', { name: 'Save quick actions', exact: true }).click();
  await expect(app.getByRole('dialog')).not.toBeVisible();
  await expect(amount).toHaveCount(0);
  await openForm(app, 'Pumping');
  await expect(app.locator('.dialog').getByLabel('Amount (ml)', { exact: true })).toBeVisible();
});

test('quick feed syncs when the device clock is a minute ahead', async ({ app, account }) => {
  await app.clock.setFixedTime(Date.now() + 60000);
  await app.getByRole('button', { name: 'Save 90 ml feed', exact: true }).click();
  await expect.poll(async () => (await account.pb.collection('entries').getFullList()).length).toBe(1);
  await synced(app);
  await expect(app.getByRole('alert')).toHaveCount(0);
});

test('earlier entry chooser, all time presets and invalid inputs', async ({ app, account }) => {
  await app.locator('.feed-card').getByRole('button', { name: 'Log earlier', exact: true }).click();
  await app.locator('.dialog').getByRole('button', { name: 'Bottle feed', exact: true }).click();
  for (const [label, minutes] of [['30 min ago', 30], ['1 hour ago', 60], ['2 hours ago', 120]] as const) {
    await app.locator('.dialog').getByRole('button', { name: label, exact: true }).click();
    const value = await app.locator('.dialog').getByLabel('When', { exact: true }).inputValue();
    expect(Math.abs(Date.now() - Date.parse(value) - minutes * 60000)).toBeLessThan(60000);
  }
  await app.locator('.dialog').getByLabel('When', { exact: true }).fill('2099-01-01T12:00');
  await app.locator('.dialog').getByRole('button', { name: 'Save record', exact: true }).click();
  await expect(app.getByRole('dialog')).toBeVisible();
  expect(await account.pb.collection('entries').getFullList()).toHaveLength(0);
  await app.locator('.dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(app.getByRole('dialog')).not.toBeVisible();
  await openForm(app, 'Growth');
  await app.locator('.dialog').getByRole('button', { name: 'Save record', exact: true }).click();
  await expect(app.locator('.dialog').getByRole('alert')).toContainText('at least one');
  await app.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await expect(app.getByRole('dialog')).not.toBeVisible();
  await openForm(app, 'Breastfeeding');
  await app.locator('.dialog').getByRole('button', { name: 'Save record', exact: true }).click();
  await expect(app.locator('.dialog').getByRole('alert')).toContainText('duration greater than zero');
});

test('date navigation, empty/filter views, modal close/cancel and JSON export', async ({ richApp: app, account }, info) => {
  await navigate(app, 'Logs');
  await expect(app.getByRole('button', { name: 'Next day', exact: true })).toBeDisabled();
  await app.getByRole('button', { name: 'Previous day', exact: true }).click();
  await expect(app.getByLabel('Log date')).toHaveValue(dateInput(1).split('T')[0]);
  await app.getByRole('button', { name: 'Next day', exact: true }).click();
  await app.getByRole('button', { name: 'Today', exact: true }).click();
  await app.getByRole('combobox', { name: 'Show', exact: true }).selectOption('vaccine');
  await expect(app.getByText('No matching logs on this day.', { exact: true })).toBeVisible();
  await navigate(app, 'More');
  const download = app.waitForEvent('download');
  await app.getByRole('button', { name: /Export selected baby's records/ }).click();
  const file = await download;
  const path = info.outputPath('export.json'); await file.saveAs(path);
  const exported = JSON.parse(await readFile(path, 'utf8'));
  expect(exported.app).toBe('BabySteps'); expect(exported.baby.id).toBe(account.baby);
  expect(exported.entries).toHaveLength(559);
  await openForm(app, 'Journal');
  await app.locator('.dialog').getByLabel('Title', { exact: true }).fill('Unsaved text');
  await app.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await expect(app.getByRole('dialog')).not.toBeVisible();
  expect(await account.pb.collection('entries').getFullList()).toHaveLength(559);
});
