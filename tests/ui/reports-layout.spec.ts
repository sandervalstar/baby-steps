import { test, expect, dateInput, navigate, dismiss, synced } from './fixtures';

test('Home shows the selected baby and the sleep timer above navigation on a phone', async ({ app }) => {
  await app.setViewportSize({ width: 390, height: 844 });
  await expect(app.getByRole('heading', { name: 'UI baby', exact: true })).toBeVisible();
  await expect(app.getByLabel('Current baby', { exact: true })).toHaveCount(0);
  await expect(app.getByRole('button', { name: 'Settings', exact: true })).toHaveCount(0);
  const bounds = await app.evaluate(() => {
    const timer = document.querySelector('.shortcut.sleep')!.getBoundingClientRect();
    const navigation = document.querySelector('.bottom-nav')!.getBoundingClientRect();
    const grid = document.querySelector('.shortcut-grid')!.getBoundingClientRect();
    const heading = document.querySelector('#quick-actions-heading')!.getBoundingClientRect();
    return { timerTop: timer.top, timerBottom: timer.bottom, navigationTop: navigation.top, gridBottom: grid.bottom, headingTop: heading.top };
  });
  expect(bounds.timerTop).toBeGreaterThanOrEqual(0);
  expect(bounds.timerBottom).toBeLessThanOrEqual(bounds.navigationTop);
  expect(bounds.headingTop).toBeGreaterThanOrEqual(bounds.gridBottom);
  await navigate(app, 'More');
  await expect(app.getByRole('combobox', { name: 'Appearance', exact: true })).toBeVisible();
});

test('comprehensive 31-day data: exact averages, stacks, missing days, static charts and all periods', async ({ richApp: app }) => {
  await navigate(app, 'Reports');
  await expect(app.locator('.average-card.bottles strong')).toHaveText('630 ml');
  await expect(app.locator('.average-card.feeds strong')).toHaveText('9 feeds');
  await expect(app.locator('.average-card.diapers strong')).toHaveText('5 changes');
  await expect(app.locator('.average-card.sleep strong')).toHaveText('7.29 h');
  await expect(app.locator('.average-card.tummy strong')).toHaveText('13.71 min');
  await expect(app.locator('.average-card.feeds')).toContainText('105 ml / bottle feed');
  await expect(app.locator('.average-card.diapers')).toContainText('4 wet · 3 dirty / day');
  await app.locator('.average-card.feeds').click();
  await expect(app.locator('.bars .day-bar')).toHaveCount(8);
  const feedStacks = await app.locator('.day-bar').evaluateAll(bars => bars.slice(0, 7).map(bar => ({
    milk: (bar.querySelector('.segment.milk') as HTMLElement).style.height,
    solids: (bar.querySelector('.segment.solids') as HTMLElement).style.height,
    label: bar.getAttribute('aria-label'),
  })));
  for (const bar of feedStacks) {
    expect(parseFloat(bar.milk)).toBeCloseTo(7 / 9 * 100);
    expect(parseFloat(bar.solids)).toBeCloseTo(2 / 9 * 100);
    expect(bar.label).toContain('Milk: 7, Solids: 2');
  }
  await app.locator('.average-card.diapers').click();
  for (const category of ['wet', 'dirty', 'mixed']) await expect(app.locator(`.segment.${category}`)).toHaveCount(8);
  const first = app.locator('.day-bar').first();
  await expect(first).toHaveAttribute('aria-label', /Wet only: 2, Dirty only: 1, Mixed: 2/);
  await expect(first.locator('.segment.wet')).toHaveAttribute('style', 'height: 40%;');
  await expect(first.locator('.segment.dirty')).toHaveAttribute('style', 'height: 20%;');
  await expect(first.locator('.segment.mixed')).toHaveAttribute('style', 'height: 40%;');
  for (const name of ['bottles', 'sleep', 'tummy']) {
    await app.locator(`.average-card.${name}`).click();
    await expect(app.locator('.bar-track')).toHaveCount(8);
  }
  await app.getByRole('button', { name: '30 days', exact: true }).click();
  await app.locator('.average-card.bottles').click();
  await expect(app.locator('.day-bar')).toHaveCount(31);
  await expect(app.locator('.day-bar[aria-label*="No logs"]')).toHaveCount(3);
  await expect(app.locator('.average-card.bottles strong')).toHaveText('640 ml');
  await expect(app.locator('.average-card.feeds')).toContainText('106.67 ml / bottle feed');
  expect(await app.locator('.bar-value').evaluateAll(labels => labels.filter(e => e.textContent?.trim()).length)).toBe(5);
  await expect(app.locator('.bars button')).toHaveCount(0);
  await expect(app.locator('table')).toHaveCount(0);
  await app.getByText('How averages are calculated', { exact: true }).click();
  await expect(app.getByText(/Only completed calendar days/)).toBeVisible();
  await app.getByRole('button', { name: 'Last 24h', exact: true }).click();
  await expect(app.locator('.day-bar')).toHaveCount(24);
  await expect(app.locator('.average-card.bottles')).toContainText('Last 24 hours');
  await expect(app.getByText('Each bar is one hour')).toBeVisible();
});

test('last 24 hours shows rolling totals and hourly buckets across midnight', async ({ app, account }) => {
  const now = Date.now() - 3000;
  const hour = 3600000;
  const records = [
    { kind: 'bottle', time: now - 25 * hour, amountMl: 900, category: 'Formula' },
    { kind: 'bottle', time: now - 23.5 * hour, amountMl: 100, category: 'Formula' },
    { kind: 'bottle', time: now - 0.5 * hour, amountMl: 120, category: 'Breast milk' },
    { kind: 'diaper', time: now - 0.25 * hour, category: 'Both' },
    { kind: 'sleep', time: now - 25 * hour, durationMs: 2 * hour },
    { kind: 'tummy', time: now - 1.5 * hour, durationMs: hour },
  ];
  for (const { time, ...record } of records) await account.pb.collection('entries').create({ baby: account.baby, author: account.user, ...record, time: new Date(time).toISOString() });
  await app.clock.setFixedTime(now);
  await app.evaluate(() => window.dispatchEvent(new Event('focus')));
  await navigate(app, 'Reports');
  await app.getByRole('button', { name: 'Last 24h', exact: true }).click();
  await expect(app.locator('.average-card.bottles strong')).toHaveText('220 ml');
  await expect(app.locator('.average-card.feeds strong')).toHaveText('2 feeds');
  await expect(app.locator('.average-card.feeds')).toContainText('110 ml / bottle feed');
  await expect(app.locator('.average-card.diapers')).toContainText('1 wet · 1 dirty');
  await expect(app.locator('.average-card.sleep strong')).toHaveText('1 h');
  await expect(app.locator('.average-card.tummy strong')).toHaveText('60 min');
  await expect(app.locator('.day-bar')).toHaveCount(24);
  await expect(app.locator('.day-bar').first()).toHaveAttribute('aria-label', /100 ml/);
  await expect(app.locator('.day-bar').last()).toHaveAttribute('aria-label', /120 ml/);
  await expect(app.locator('.hours .bar-value')).toHaveCount(24);
  await expect(app.locator('.hours .bar-value').first()).toHaveText('100');
  await expect(app.locator('.hours .bar-value').nth(1)).toHaveText('—');
  await expect(app.locator('.hours .bar-value').last()).toHaveText('120');
  await app.getByText('Hourly details', { exact: true }).click();
  await expect(app.locator('.hourly-details tbody tr')).toHaveCount(24);
  await expect(app.locator('.hourly-details tbody tr').first()).toContainText('100 ml');
  await expect(app.locator('.hourly-details tbody tr').last()).toContainText('120 ml');
  await app.locator('.average-card.tummy').click();
  await expect(app.locator('.day-bar').nth(22)).toHaveAttribute('aria-label', /30 min/);
  await expect(app.locator('.day-bar').last()).toHaveAttribute('aria-label', /30 min/);
  await expect(app.locator('.hours .bar-value').nth(22)).toHaveText('30');
  await expect(app.locator('.hours .bar-value').last()).toHaveText('30');
  await expect(app.locator('.hourly-details tbody tr').last()).toContainText('30 min');
  await app.getByRole('button', { name: '7 days', exact: true }).click();
  await expect(app.locator('.day-bar')).toHaveCount(8);
  await expect(app.locator('.average-card.bottles')).toContainText('Average / day');
});

test('weighted milk-per-bottle and midnight sleep/tummy splits exclude today and non-tummy activity', async ({ app, account }) => {
  const at = (days: number, hour: number, minute = 0) => {
    const time = new Date(dateInput(days, hour)); time.setMinutes(minute); return time.toISOString();
  };
  for (const entry of [
    { kind: 'bottle', time: at(1, 10), amountMl: 100, category: 'Formula' },
    { kind: 'bottle', time: at(2, 10), amountMl: 200, category: 'Breast milk' },
    { kind: 'bottle', time: at(2, 12), amountMl: 300, category: 'Breast milk' },
    { kind: 'bottle', time: new Date().toISOString(), amountMl: 1000, category: 'Formula' },
    { kind: 'sleep', time: at(1, 23), durationMs: 7200000 },
    { kind: 'tummy', time: at(1, 23, 50), durationMs: 1200000 },
    { kind: 'activity', time: at(2, 10), durationMs: 5400000, title: 'Play is not tummy time', category: 'Play' },
  ]) await account.pb.collection('entries').create({ baby: account.baby, author: account.user, ...entry });
  await synced(app);
  await navigate(app, 'Reports');
  await expect(app.locator('.average-card.bottles strong')).toHaveText('300 ml');
  await expect(app.locator('.average-card.feeds')).toContainText('200 ml / bottle feed');
  await expect(app.locator('.average-card.sleep strong')).toHaveText('1 h');
  await expect(app.locator('.average-card.tummy strong')).toHaveText('10 min');
  await app.locator('.average-card.sleep').click();
  await expect(app.locator('.day-bar').nth(6)).toHaveAttribute('aria-label', /1 h/);
  const elapsedToday = Math.min(3600000, Date.now() - new Date(dateInput(0, 0)).getTime());
  const hours = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(elapsedToday / 3600000);
  await expect(app.locator('.day-bar').last()).toHaveAttribute('aria-label', new RegExp(`${hours} h`));
  await app.locator('.average-card.tummy').click();
  await expect(app.locator('.day-bar').nth(6)).toHaveAttribute('aria-label', /10 min/);
  await expect(app.locator('.day-bar').nth(5)).toHaveAttribute('aria-label', /No logs/);
});

test('empty reports and backdated bottles change only the completed-day average', async ({ app }) => {
  await navigate(app, 'Reports');
  await expect(app.locator('.average-card strong')).toHaveText(['—', '—', '—', '—', '—']);
  await app.getByRole('button', { name: 'Last 24h', exact: true }).click();
  await expect(app.locator('.average-card strong')).toHaveText(['—', '—', '—', '—', '—']);
  await expect(app.locator('.day-bar')).toHaveCount(24);
  await navigate(app, 'Home');
  await app.locator('.feed-card').getByRole('button', { name: 'Log earlier', exact: true }).click();
  await app.locator('.dialog').getByRole('button', { name: 'Bottle feed', exact: true }).click();
  await app.locator('.dialog').getByLabel('When', { exact: true }).fill(dateInput(1));
  await app.locator('.dialog').getByLabel('Amount (ml)', { exact: true }).fill('100');
  await app.locator('.dialog').getByRole('button', { name: 'Save record', exact: true }).click(); await synced(app);
  await navigate(app, 'Reports');
  await expect(app.locator('.average-card.bottles strong')).toHaveText('100 ml');
  await navigate(app, 'Home');
  await app.getByRole('button', { name: 'Save 100 ml feed', exact: true }).click(); await synced(app);
  await navigate(app, 'Reports');
  await expect(app.locator('.average-card.bottles strong')).toHaveText('100 ml');
});

test('responsive light/dark layouts, primary target size, chart label collisions and keyboard dialog', async ({ richApp: app }) => {
  for (const theme of ['light', 'dark'] as const) {
    await app.emulateMedia({ colorScheme: theme });
    for (const size of [{ width: 320, height: 568 }, { width: 375, height: 667 }, { width: 390, height: 844 }, { width: 1024, height: 768 }, { width: 1440, height: 900 }]) {
      await app.setViewportSize(size); await navigate(app, 'Home');
      await app.locator('ion-content').first().evaluate(e => (e as HTMLElement & { scrollToTop: (duration: number) => Promise<void> }).scrollToTop(0));
      expect(await app.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const targets = await app.locator('.diaper-actions ion-button,.feed-card .primary').evaluateAll(buttons => buttons.map(b => {
        const r = b.getBoundingClientRect(); return { width: r.width, height: r.height, clipped: b.scrollWidth > b.clientWidth };
      }));
      for (const r of targets) { expect(r.width).toBeGreaterThanOrEqual(44); expect(r.height).toBeGreaterThanOrEqual(44); expect(r.clipped).toBe(false); }
      if (size.width < 900) {
        const clearance = await app.evaluate(() => document.querySelector('.bottom-nav')!.getBoundingClientRect().top - document.querySelector('.diaper-card')!.getBoundingClientRect().bottom);
        expect(clearance).toBeGreaterThanOrEqual(0);
      }
      await navigate(app, 'Reports');
      await app.getByRole('button', { name: 'Last 24h', exact: true }).click();
      const hourly = app.locator('.bars.hours');
      const chartWidth = await hourly.evaluate(element => ({ scroll: element.scrollWidth, client: element.clientWidth }));
      expect(chartWidth.scroll).toBeLessThanOrEqual(chartWidth.client);
      const bars = await hourly.locator('.day-bar').evaluateAll(elements => elements.map(e => {
        const bounds = e.getBoundingClientRect(), parent = e.parentElement!.getBoundingClientRect();
        return { left: bounds.left, right: bounds.right, parentLeft: parent.left, parentRight: parent.right, width: bounds.width };
      }));
      expect(bars).toHaveLength(24);
      for (const bar of bars) {
        expect(bar.width).toBeGreaterThan(0);
        expect(bar.left).toBeGreaterThanOrEqual(bar.parentLeft - 0.5);
        expect(bar.right).toBeLessThanOrEqual(bar.parentRight + 0.5);
      }
      const hourLabels = await hourly.locator('.bar-date').evaluateAll(elements => elements.filter(e => e.textContent?.trim()).map(e => ({ left: e.getBoundingClientRect().left, right: e.getBoundingClientRect().right, scrollWidth: e.scrollWidth, clientWidth: e.clientWidth })));
      expect(hourLabels).toHaveLength(4);
      for (let i = 0; i < hourLabels.length; i++) {
        expect(hourLabels[i].scrollWidth).toBeLessThanOrEqual(hourLabels[i].clientWidth);
        if (i) expect(hourLabels[i].left).toBeGreaterThanOrEqual(hourLabels[i - 1].right);
      }
      expect(await app.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      for (const metric of ['bottles', 'feeds', 'diapers', 'sleep', 'tummy']) {
        await app.locator(`.average-card.${metric}`).click();
        const values = await hourly.locator('.bar-value > span').evaluateAll(elements => elements.map(e => {
          const r = e.getBoundingClientRect(), container = e.parentElement!.getBoundingClientRect();
          return { text: e.textContent, left: r.left, right: r.right, top: r.top, bottom: r.bottom, containerTop: container.top, containerBottom: container.bottom };
        }));
        expect(values).toHaveLength(24);
        for (let i = 0; i < values.length; i++) {
          expect(values[i].text?.trim()).toBeTruthy();
          expect(values[i].top).toBeGreaterThanOrEqual(values[i].containerTop - 0.5);
          expect(values[i].bottom).toBeLessThanOrEqual(values[i].containerBottom + 0.5);
          if (i) expect(values[i].left).toBeGreaterThanOrEqual(values[i - 1].right);
        }
      }
      await app.getByRole('button', { name: '30 days', exact: true }).click();
      for (const metric of ['bottles', 'feeds', 'diapers', 'sleep', 'tummy']) {
        await app.locator(`.average-card.${metric}`).click();
        const labels = await app.locator('.bar-value').evaluateAll(elements => elements.filter(e => e.textContent?.trim()).map(e => ({ left: e.getBoundingClientRect().left, right: e.getBoundingClientRect().right })));
        for (let i = 1; i < labels.length; i++) expect(labels[i].left).toBeGreaterThanOrEqual(labels[i - 1].right);
      }
      expect(await app.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  }
  await app.setViewportSize({ width: 390, height: 844 }); await navigate(app, 'Home'); await dismiss(app);
  await app.getByRole('button', { name: 'Switch', exact: true }).click();
  await expect(app.getByRole('dialog')).toBeVisible();
  await app.keyboard.press('Escape');
  await expect(app.getByRole('dialog')).not.toBeVisible();
  await expect(app.getByRole('button', { name: 'Switch', exact: true })).toBeFocused();
});
