import type { Page } from '@playwright/test';
import { test, expect, navigate, openForm, synced, dismiss } from './fixtures';

async function verifyControls(page: Page) {
  const controls = await page.getByRole('button').evaluateAll(buttons => buttons
    .filter(button => button.getBoundingClientRect().width && button.getBoundingClientRect().height)
    .map(button => {
      const root = button.getRootNode();
      const host = root instanceof ShadowRoot ? root.host : button;
      const style = getComputedStyle(button), rect = button.getBoundingClientRect();
      return {
        text: button.textContent?.trim(),
        ionic: host.matches('ion-button, ion-item'),
        width: rect.width, height: rect.height,
        border: parseFloat(style.borderTopWidth),
        background: style.backgroundColor,
        grouped: Boolean(host.closest('.bottom-nav, .units, .periods')),
      };
    }));
  expect(controls.length).toBeGreaterThan(0);
  for (const control of controls) {
    expect(control.ionic, `${control.text}: Ionic action`).toBe(true);
    expect(control.width, `${control.text}: touch width`).toBeGreaterThanOrEqual(44);
    expect(control.height, `${control.text}: touch height`).toBeGreaterThanOrEqual(44);
    if (!control.grouped) {
      expect(control.border > 0 || !['transparent', 'rgba(0, 0, 0, 0)'].includes(control.background),
        `${control.text}: visible button or settings row`).toBe(true);
    }
  }
}

test('consistent Ionic actions, outlined secondary controls and recognizable settings in both themes', async ({ richApp: app }) => {
  for (const theme of ['light', 'dark'] as const) {
    await app.emulateMedia({ colorScheme: theme });
    await app.setViewportSize({ width: 320, height: 568 });
    for (const view of ['Home', 'Logs', 'Reports', 'More'] as const) {
      await navigate(app, view); await verifyControls(app);
    }
    await expect(app.locator('.settings-row')).toHaveCount(8);
    const settings = await app.locator('.settings-row').evaluateAll(items => items.map(item => ({
      border: parseFloat(getComputedStyle(item).borderTopWidth),
      detail: item.shadowRoot?.querySelector('.item-detail-icon') !== null,
    })));
    for (const row of settings) { expect(row.border).toBe(1); expect(row.detail).toBe(true); }
    await openForm(app, 'Journal'); await verifyControls(app);
    await app.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(app.getByRole('dialog')).not.toBeVisible();
    await app.getByRole('button', { name: "Edit UI baby's profile", exact: true }).click();
    await verifyControls(app);
    await app.getByRole('button', { name: 'Close dialog', exact: true }).click();
    await expect(app.getByRole('dialog')).not.toBeVisible();
    await expect(app.getByRole('button', { name: "Edit UI baby's profile", exact: true })).toBeFocused();
  }
});

test('button groups and surrounding content have consistent spacing on mobile and desktop', async ({ richApp: app }) => {
  test.setTimeout(90000);
  const verticalGap = async (above: string, below: string, minimum: number) => {
    await expect(app.locator(above)).toBeVisible();
    await expect(app.locator(below)).toBeVisible();
    const gap = await app.evaluate(({ above, below }) => {
      const a = document.querySelector(above)!, b = document.querySelector(below)!;
      return b.getBoundingClientRect().top - a.getBoundingClientRect().bottom;
    }, { above, below });
    expect(gap, `${above} to ${below}`).toBeGreaterThanOrEqual(minimum);
  };
  const groupGaps = async (selector: string) => {
    const gaps = await app.locator(selector).evaluateAll(groups => groups.map(group => parseFloat(getComputedStyle(group).gap)));
    for (const gap of gaps) expect(gap, selector).toBeGreaterThanOrEqual(8);
  };
  for (const theme of ['light', 'dark'] as const) {
    await app.emulateMedia({ colorScheme: theme });
    for (const size of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 1440, height: 900 }]) {
      await app.setViewportSize(size);
      await navigate(app, 'Home');
      await verticalGap('.home-shortcuts .section-heading ion-button', '.shortcut-grid', 12);
      await groupGaps('.shortcut-grid, .diaper-actions, .feed-footer');
      const start = app.locator('.shortcut.sleep').getByRole('button', { name: 'Start timer', exact: true });
      if (await start.isVisible()) await start.click();
      await groupGaps('.timer-actions');
      await dismiss(app);
      await app.getByRole('button', { name: 'Switch', exact: true }).click();
      await groupGaps('.mode-choice');
      await app.getByRole('button', { name: 'Close dialog', exact: true }).click();
      await expect(app.getByRole('dialog')).not.toBeVisible();
      await navigate(app, 'Logs');
      await verticalGap('.section-heading ion-button', '.logs', 12);
      await navigate(app, 'Reports');
      await groupGaps('.average-grid');
      await navigate(app, 'More');
      await groupGaps('.feature-grid');
      await app.getByRole('button', { name: "Edit UI baby's profile", exact: true }).click();
      await verticalGap('.entry-form > ion-button.primary', '.entry-form > ion-button.danger', 8);
      await app.getByRole('button', { name: 'Close dialog', exact: true }).click();
      await expect(app.getByRole('dialog')).not.toBeVisible();
      await openForm(app, 'Milestone');
      await verticalGap('.entry-form > p:last-of-type', '.entry-form > ion-button.primary', 12);
      await verticalGap('.entry-form > ion-button.primary', '.form-footer', 8);
      await app.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(app.getByRole('dialog')).not.toBeVisible();
    }
  }
});

test('selected Ionic controls have visible state and keyboard feed submission saves exactly once', async ({ app, account }) => {
  const amount = app.getByLabel('Amount', { exact: true });
  for (const theme of ['light', 'dark'] as const) {
    await app.emulateMedia({ colorScheme: theme });
    await expect(amount).toHaveCSS('border-top-width', '1px');
    const colors = await amount.evaluate(input => ({
      field: getComputedStyle(input).backgroundColor,
      card: getComputedStyle(input.closest('.feed-card')!).backgroundColor,
    }));
    expect(colors.field).not.toBe(colors.card);
    await amount.focus();
    await expect(amount).toHaveCSS('outline-width', '2px');
    await amount.fill('135');
    await expect(app.getByRole('button', { name: 'Save 135 ml feed', exact: true })).toBeVisible();
  }
  const selected = app.locator('.units ion-button[data-selected="true"]');
  await expect(selected).toHaveText('ml');
  await expect(app.getByRole('button', { name: 'ml', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(selected).toHaveCSS('--border-width', '1px');
  await app.getByRole('button', { name: 'fl oz', exact: true }).click();
  await expect(selected).toHaveText('fl oz');
  await expect(app.getByRole('button', { name: 'fl oz', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(app.getByRole('button', { name: 'ml', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await app.getByRole('button', { name: '4 fl oz', exact: true }).click();
  await expect(app.locator('.presets ion-button[data-selected="true"]')).toHaveText('4 fl oz');
  await app.getByLabel('Amount', { exact: true }).focus();
  await app.getByLabel('Amount', { exact: true }).press('Enter');
  await synced(app);
  expect(await account.pb.collection('entries').getFullList()).toHaveLength(1);
  await navigate(app, 'Reports');
  await expect(app.locator('.bottom-nav ion-button[data-selected="true"]')).toHaveText('Reports');
  await expect(app.locator('.average-card[data-selected="true"]')).toHaveClass(/bottles/);
  await expect(app.locator('.average-card[data-selected="true"]')).toHaveCSS('--border-width', '2px');
  await app.locator('.average-card.diapers').click();
  await expect(app.locator('.average-card[data-selected="true"]')).toHaveClass(/diapers/);
  await app.getByRole('button', { name: '30 days', exact: true }).click();
  await expect(app.locator('.periods ion-button[data-selected="true"]')).toHaveText('30 days');
});
