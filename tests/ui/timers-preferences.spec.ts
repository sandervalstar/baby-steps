import { test, expect, dismiss, navigate, synced } from './fixtures';

function contrast(a: string, b: string) {
  const luminance = (color: string) => {
    const rgb = color.startsWith('#')
      ? [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16))
      : color.match(/\d+/g)!.slice(0, 3).map(Number);
    const linear = rgb.map(n => n / 255 <= .04045 ? n / 255 / 12.92 : ((n / 255 + .055) / 1.055) ** 2.4);
    return linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722;
  };
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
}

test('three dark palettes apply across views and dialogs, persist, and respect system/light appearance', async ({ richApp: app }) => {
  const palettes = [
    { key: 'midnight', bg: '#0b1422', accent: '#72c6d0' },
    { key: 'graphite', bg: '#15161a', accent: '#aaa4ef' },
    { key: 'charcoal', bg: '#1b1b1a', accent: '#88b8aa' },
  ];
  const tokens = () => app.locator('html').evaluate(el => {
    const style = getComputedStyle(el);
    return { bg: style.getPropertyValue('--bg').trim(), accent: style.getPropertyValue('--sage').trim(),
      themeColor: document.querySelector('meta[name="theme-color"]')?.getAttribute('content'), colorScheme: style.colorScheme };
  });
  await app.emulateMedia({ colorScheme: 'dark' });
  for (const palette of palettes) {
    await navigate(app, 'More');
    await app.getByRole('combobox', { name: 'Dark theme', exact: true }).selectOption(palette.key);
    await expect(app.locator('html')).toHaveAttribute('data-dark-theme', palette.key);
    expect(await tokens()).toEqual({ bg: palette.bg, accent: palette.accent, themeColor: '#000000', colorScheme: 'dark' });
    const colors = await app.locator('html').evaluate(el => {
      const style = getComputedStyle(el);
      return Object.fromEntries(['text', 'muted', 'surface', 'raised', 'control'].map(key => [key, style.getPropertyValue(`--${key}`).trim()]));
    });
    for (const surface of ['surface', 'raised']) {
      expect(contrast(colors.text, colors[surface]), `${palette.key}: text contrast`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.muted, colors[surface]), `${palette.key}: secondary contrast`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.control, colors[surface]), `${palette.key}: control contrast`).toBeGreaterThanOrEqual(3);
    }
    await app.reload(); await synced(app);
    await expect(app.locator('html')).toHaveAttribute('data-dark-theme', palette.key);
    for (const view of ['Home', 'Logs', 'Reports', 'More'] as const) {
      await navigate(app, view);
      expect(await tokens()).toEqual({ bg: palette.bg, accent: palette.accent, themeColor: '#000000', colorScheme: 'dark' });
      const overflow = await app.locator('.app').evaluate(el => el.scrollWidth > el.clientWidth);
      expect(overflow, `${palette.key} ${view}: no horizontal overflow`).toBe(false);
    }
    await app.getByRole('combobox', { name: 'Appearance', exact: true }).selectOption('light');
    await expect(app.locator('html')).not.toHaveClass(/dark/);
    expect((await tokens()).bg).toBe('#f7f8f2');
    expect((await tokens()).themeColor).toBe('#000000');
    expect((await tokens()).colorScheme).toBe('light');
    await app.getByRole('combobox', { name: 'Appearance', exact: true }).selectOption('dark');
    await app.emulateMedia({ colorScheme: 'light' });
    await expect(app.locator('html')).toHaveClass(/dark/);
    await navigate(app, 'Home');
    const primary = app.locator('.feed-card ion-button.primary').locator('button');
    await expect(primary).toBeVisible();
    const primaryStyles = await primary.evaluate(el => ({
      background: getComputedStyle(el).backgroundColor, color: getComputedStyle(el).color,
    }));
    const rgb = (hex: string) => `rgb(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
    expect(primaryStyles.background).toBe(rgb(palette.accent));
    expect(primaryStyles.color).not.toBe(primaryStyles.background);
    expect(contrast(primaryStyles.color, primaryStyles.background)).toBeGreaterThanOrEqual(4.5);
    await app.getByRole('button', { name: 'Switch', exact: true }).click();
    await expect(app.getByRole('dialog')).toBeVisible();
    expect(await tokens()).toEqual({ bg: palette.bg, accent: palette.accent, themeColor: '#000000', colorScheme: 'dark' });
    await app.getByRole('button', { name: 'Close dialog', exact: true }).click();
    await expect(app.getByRole('dialog')).not.toBeVisible();
    await navigate(app, 'More');
    await app.getByRole('combobox', { name: 'Appearance', exact: true }).selectOption('system');
    await expect(app.locator('html')).not.toHaveClass(/dark/);
    expect((await tokens()).themeColor).toBe('#000000');
    await app.emulateMedia({ colorScheme: 'dark' });
    await expect(app.locator('html')).toHaveClass(/dark/);
    expect((await tokens()).themeColor).toBe('#000000');
  }
  await app.reload(); await synced(app); await navigate(app, 'More');
  await expect(app.getByRole('combobox', { name: 'Dark theme', exact: true })).toHaveValue('charcoal');
});

test('nursing: exact active time, side switching, paused reload and feeding default', async ({ app, account }) => {
  const base = Date.now() - 60000;
  await app.clock.setFixedTime(base);
  await app.getByRole('button', { name: 'Switch', exact: true }).click();
  await app.getByRole('button', { name: 'Breastfeeding this time', exact: true }).click();
  await app.getByRole('button', { name: 'Start left side', exact: true }).click();
  await app.clock.setFixedTime(base + 10000);
  await app.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(app.locator('.breast-clock')).toHaveText('00:10');
  await expect(app.getByRole('button', { name: 'Switch', exact: true })).toBeDisabled();
  await app.clock.setFixedTime(base + 30000);
  await app.getByRole('button', { name: /^Right/ }).click();
  await navigate(app, 'Reports'); await navigate(app, 'Home');
  await expect(app.locator('.breast-clock')).toHaveText('00:10');
  await app.reload(); await synced(app);
  await expect(app.locator('.breast-clock')).toHaveText('00:10');
  await app.getByRole('button', { name: 'Resume', exact: true }).click();
  await app.clock.setFixedTime(base + 35000);
  await app.getByRole('button', { name: 'Pause', exact: true }).click();
  await app.getByRole('button', { name: 'Finish & save feed', exact: true }).click(); await synced(app);
  expect((await account.pb.collection('entries').getFullList())[0]).toMatchObject({ kind: 'nursing', durationMs: 15000, leftMs: 10000, rightMs: 5000 });
  await expect(app.getByRole('heading', { name: 'Bottle feed', exact: true })).toBeVisible();
  await dismiss(app);
  await app.getByRole('button', { name: 'Switch', exact: true }).click();
  await app.locator('.mode-choice').filter({ hasText: 'Breastfeeding' }).getByRole('button', { name: 'Make default', exact: true }).click();
  await app.reload(); await synced(app);
  await expect(app.getByRole('heading', { name: 'Breastfeeding', exact: true })).toBeVisible();
});

for (const kind of ['sleep', 'tummy'] as const) {
  test(`${kind}: pause/resume/reload, running shortcut protection, baby switch and finish`, async ({ app, account }) => {
    const base = Date.now() - 60000;
    await app.clock.setFixedTime(base);
    await app.locator(`.shortcut.${kind}`).getByRole('button', { name: 'Start timer', exact: true }).click();
    await app.clock.setFixedTime(base + 10000);
    await app.locator(`.shortcut.${kind}`).getByRole('button', { name: 'Pause', exact: true }).click();
    await dismiss(app);
    await app.getByRole('button', { name: 'Customize', exact: true }).click();
    await app.locator('.dialog').getByRole('checkbox', { name: kind === 'sleep' ? 'Sleep' : 'Tummy time', exact: true }).uncheck();
    await app.getByRole('button', { name: 'Save quick actions', exact: true }).click();
    await expect(app.locator(`.shortcut.${kind}`)).toBeVisible();
    const second = await account.pb.collection('babies').create({ name: 'Second baby', birthday: '2026-01-01 00:00:00Z', owner: account.user });
    await app.evaluate(() => window.dispatchEvent(new Event('focus')));
    await navigate(app, 'More');
    await expect(app.getByRole('combobox', { name: 'Current baby', exact: true })).toContainText('Second baby');
    await Promise.all([
      app.waitForResponse(response => response.url().includes('/api/collections/entries/records') && response.url().includes(second.id) && response.ok()),
      app.getByRole('combobox', { name: 'Current baby', exact: true }).selectOption(second.id),
    ]);
    await navigate(app, 'Home');
    await expect(app.getByRole('heading', { name: 'Second baby', exact: true })).toBeVisible();
    await expect(app.locator(`.shortcut.${kind}`)).not.toBeVisible();
    await navigate(app, 'More');
    await Promise.all([
      app.waitForResponse(response => response.url().includes('/api/collections/entries/records') && response.url().includes(account.baby) && response.ok()),
      app.getByRole('combobox', { name: 'Current baby', exact: true }).selectOption(account.baby),
    ]);
    await navigate(app, 'Home');
    await expect(app.getByRole('heading', { name: 'UI baby', exact: true })).toBeVisible();
    await expect(app.locator(`.shortcut.${kind} .timer-small`)).toHaveText('00:10');
    await synced(app);
    await app.reload(); await synced(app);
    await expect(app.locator(`.shortcut.${kind} .timer-small`)).toHaveText('00:10');
    await app.clock.setFixedTime(base + 30000);
    await app.locator(`.shortcut.${kind}`).getByRole('button', { name: 'Resume', exact: true }).click();
    await app.clock.setFixedTime(base + 35000);
    await app.locator(`.shortcut.${kind}`).getByRole('button', { name: 'Finish & save', exact: true }).click(); await synced(app);
    await expect(app.locator(`.shortcut.${kind}`)).not.toBeVisible();
    expect((await account.pb.collection('entries').getFullList())[0]).toMatchObject({ kind, baby: account.baby, durationMs: 15000 });
  });
}

test('all customizable shortcuts, system/light/dark overrides, units and defaults persist', async ({ app }) => {
  await app.getByRole('button', { name: 'Customize', exact: true }).click();
  await expect(app.locator('.dialog').getByRole('checkbox')).toHaveCount(11);
  for (const checkbox of await app.locator('.dialog').getByRole('checkbox').all()) await checkbox.check();
  await app.getByRole('button', { name: 'Save quick actions', exact: true }).click();
  await expect(app.locator('.shortcut')).toHaveCount(11);
  await expect(app.getByLabel('Pumping amount (ml)', { exact: true })).toBeVisible();
  for (const label of ['Solid foods', 'Activity', 'Growth', 'Temperature', 'Medicine', 'Vaccine', 'Milestone', 'Journal']) {
    await app.locator('.shortcut-grid').getByRole('button', { name: label, exact: true }).click();
    await expect(app.locator('.dialog').getByRole('heading', { name: label, exact: true })).toBeVisible();
    await app.getByRole('button', { name: 'Close dialog', exact: true }).click();
    await expect(app.getByRole('dialog')).not.toBeVisible();
  }
  await navigate(app, 'More');
  await app.emulateMedia({ colorScheme: 'dark' });
  await expect(app.locator('html')).toHaveClass(/dark/);
  await app.getByRole('combobox', { name: 'Appearance', exact: true }).selectOption('light');
  await expect(app.locator('html')).not.toHaveClass(/dark/);
  await app.getByRole('combobox', { name: 'Appearance', exact: true }).selectOption('dark');
  await app.emulateMedia({ colorScheme: 'light' });
  await expect(app.locator('html')).toHaveClass(/dark/);
  await app.getByRole('combobox', { name: 'Volume unit', exact: true }).selectOption('oz');
  await app.getByRole('combobox', { name: 'Default feeding', exact: true }).selectOption('nursing');
  await app.reload(); await synced(app);
  await expect(app.locator('html')).toHaveClass(/dark/);
  await expect(app.locator('.shortcut')).toHaveCount(11);
  await expect(app.getByRole('heading', { name: 'Breastfeeding', exact: true })).toBeVisible();
  await navigate(app, 'More');
  await expect(app.getByRole('combobox', { name: 'Volume unit', exact: true })).toHaveValue('oz');
  await expect(app.getByRole('combobox', { name: 'Default feeding', exact: true })).toHaveValue('nursing');
  await app.getByRole('button', { name: 'Customize Home', exact: true }).click();
  await expect(app.locator('.dialog').getByRole('checkbox')).toHaveCount(11);
  for (const checkbox of await app.locator('.dialog').getByRole('checkbox').all()) await checkbox.uncheck();
  await app.getByRole('button', { name: 'Save quick actions', exact: true }).click();
  await expect(app.getByRole('dialog')).not.toBeVisible();
  await app.reload(); await synced(app);
  await expect(app.locator('.shortcut')).toHaveCount(0);
  await expect(app.locator('.feed-card')).toBeVisible();
  await expect(app.locator('.diaper-card')).toBeVisible();
});
