import { test, expect, navigate, synced, dismiss } from './fixtures';
import type { Components } from '@ionic/core';

test('pull-to-refresh syncs all main screens, waits for in-flight work and completes on rejection/offline', async ({ app, context, browserName }) => {
  test.setTimeout(60000);
  const refresher = app.locator('ion-refresher');
  const pull = async () => {
    await app.locator('ion-content').first().evaluate(async el => {
      await (el as HTMLElement & Pick<Components.IonContent, 'scrollToTop'>).scrollToTop(0);
    });
    if (browserName === 'webkit') {
      await app.evaluate(async () => {
        const target = document.querySelector('ion-content')!;
        const send = (type: string, y: number) => {
          const touch = { identifier: 1, target, clientX: 180, clientY: y };
          const event = new Event(type, { bubbles: true, cancelable: true });
          Object.defineProperties(event, {
            touches: { value: type === 'touchend' ? [] : [touch] },
            changedTouches: { value: [touch] },
            targetTouches: { value: type === 'touchend' ? [] : [touch] },
          });
          target.dispatchEvent(event);
        };
        send('touchstart', 140);
        for (let y = 150; y <= 300; y += 10) {
          send('touchmove', y); await new Promise(resolve => requestAnimationFrame(resolve));
        }
        send('touchend', 300);
      });
    } else {
      await app.mouse.move(180, 140); await app.mouse.down();
      await app.mouse.move(180, 300, { steps: 15 }); await app.mouse.up();
    }
  };
  for (const view of ['Home', 'Logs', 'Reports', 'More'] as const) {
    await navigate(app, view);
    const request = app.waitForRequest(request => request.method() === 'GET'
      && request.url().includes('/api/collections/babies/records'));
    await pull(); await request; await synced(app);
    await expect(refresher).not.toHaveClass(/refresher-active/);
  }
  let release!: () => void, started!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const ready = new Promise<void>(resolve => { started = resolve; });
  let hold = true;
  await app.route('**/api/collections/entries/records?*', async route => {
    if (hold && route.request().method() === 'GET') {
      hold = false; started(); await held; await route.continue();
    } else await route.continue();
  });
  await app.evaluate(() => window.dispatchEvent(new Event('focus'))); await ready;
  try {
    await pull();
    await expect(refresher).toHaveClass(/refresher-refreshing/);
    await app.waitForTimeout(300);
    await expect(refresher).toHaveClass(/refresher-refreshing/);
  } finally { release(); }
  await synced(app);
  await expect(refresher).not.toHaveClass(/refresher-active/);
  await app.route('**/api/collections/babies/records?*', route => route.fulfill({
    status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Synthetic refresh rejection', data: {} }),
  }));
  await pull();
  await expect(app.getByRole('alert')).toContainText('Synthetic refresh rejection');
  await expect(app.locator('.sync-state')).toHaveText('Sync unavailable');
  await expect(refresher).not.toHaveClass(/refresher-active/);
  await app.unroute('**/api/collections/babies/records?*');
  await pull(); await synced(app);
  await expect(app.getByRole('alert')).not.toBeVisible();
  await expect(refresher).not.toHaveClass(/refresher-active/);
  await context.setOffline(true);
  await expect(app.locator('.sync-state')).toHaveText('Offline');
  await pull();
  await expect(refresher).not.toHaveClass(/refresher-active/);
  await navigate(app, 'Home');
  await app.getByRole('button', { name: 'Switch', exact: true }).click();
  await expect(app.getByRole('dialog')).toBeVisible();
  await expect(refresher).toHaveJSProperty('disabled', true);
});

test('production PWA offline reload, queued create/edit/delete/undo and reconnect', async ({ app, account, context }) => {
  test.setTimeout(60000);
  await app.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await app.reload(); await synced(app);
  await expect.poll(() => app.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await expect(app.locator('.sync-state')).toHaveText('Offline');
  await app.getByRole('button', { name: 'Save 90 ml feed', exact: true }).click();
  await expect(app.locator('.sync-state')).toHaveText('1 pending');
  expect(await account.pb.collection('entries').getFullList()).toHaveLength(0);
  await app.reload();
  await expect(app.getByRole('heading', { name: 'Bottle feed', exact: true })).toBeVisible();
  await expect(app.locator('.sync-state')).toHaveText('1 pending');
  await navigate(app, 'Logs');
  await expect(app.locator('.logs li')).toHaveCount(1);
  await app.locator('.logs li ion-item').click();
  await app.locator('.dialog').getByLabel('Amount (ml)', { exact: true }).fill('150');
  await app.getByRole('button', { name: 'Save record', exact: true }).click();
  await expect(app.getByRole('dialog')).not.toBeVisible();
  await expect(app.locator('.sync-state')).toHaveText('2 pending');
  await dismiss(app);
  await app.locator('.logs li ion-item').click();
  app.once('dialog', d => d.accept());
  await app.getByRole('button', { name: 'Delete record', exact: true }).click();
  await expect(app.getByRole('dialog')).not.toBeVisible();
  await expect(app.locator('.logs li')).toHaveCount(0);
  await app.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(app.locator('.logs li')).toHaveCount(1);
  await expect(app.locator('.sync-state')).toHaveText('4 pending');
  await context.setOffline(false);
  await expect.poll(() => app.evaluate(() => navigator.onLine)).toBe(true);
  await expect(app.locator('.sync-state')).toHaveText('Up to date', { timeout: 35000 });
  expect(await account.pb.collection('entries').getFullList()).toHaveLength(1);
  expect((await account.pb.collection('entries').getFullList())[0].amountMl).toBe(150);
  await app.reload(); await synced(app); await navigate(app, 'Logs');
  await expect(app.locator('.logs li')).toHaveCount(1);
});

test('refresh during multiple pending revisions never duplicates records or resurrects deletes', async ({ app, account }) => {
  await app.getByRole('button', { name: 'Save 90 ml feed', exact: true }).click(); await synced(app);
  await navigate(app, 'Logs');
  await app.evaluate(user => {
    const original = Storage.prototype.setItem;
    const writes: number[] = [];
    Object.defineProperty(window, 'entryDuplicateWrites', { value: writes });
    Storage.prototype.setItem = function (key, value) {
      if (key === `babysteps:records:${user}`) {
        const entries = JSON.parse(value).entries as { id: string }[];
        writes.push(entries.length - new Set(entries.map(e => e.id)).size);
      }
      original.call(this, key, value);
    };
  }, account.user);
  let release!: () => void, started!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const ready = new Promise<void>(resolve => { started = resolve; });
  let hold = true;
  await app.route('**/api/collections/entries/records?*', async route => {
    const filter = new URL(route.request().url()).searchParams.get('filter') || '';
    if (hold && filter.includes('baby') && route.request().method() === 'GET') {
      hold = false;
      const response = await route.fetch();
      started(); await held;
      await route.fulfill({ response });
    } else await route.continue();
  });
  await app.evaluate(() => window.dispatchEvent(new Event('focus')));
  await ready;
  try {
    for (const amount of ['110', '140']) {
      await dismiss(app);
      await app.locator('.logs li ion-item').click();
      await app.locator('.dialog').getByLabel('Amount (ml)', { exact: true }).fill(amount);
      await app.getByRole('button', { name: 'Save record', exact: true }).click();
      await expect(app.getByRole('dialog')).not.toBeVisible();
    }
    await dismiss(app);
    await app.locator('.logs li ion-item').click();
    app.once('dialog', d => d.accept());
    await app.getByRole('button', { name: 'Delete record', exact: true }).click();
    await expect(app.getByRole('dialog')).not.toBeVisible();
    await app.getByRole('button', { name: 'Undo', exact: true }).click();
  } finally { release(); }
  await synced(app);
  expect(await app.evaluate(() => Reflect.get(window, 'entryDuplicateWrites').every((count: number) => count === 0))).toBe(true);
  await expect(app.locator('.logs li')).toHaveCount(1);
  expect((await account.pb.collection('entries').getFullList())[0].amountMl).toBe(140);
});

test('server rejection retains pending changes, explicit error, discard restores remote state', async ({ app, account }) => {
  await app.route('**/api/collections/entries/records', route => route.request().method() === 'POST'
    ? route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ message: 'Synthetic access rejection', data: {} }) })
    : route.continue());
  await app.getByRole('button', { name: 'Wet', exact: true }).click();
  await expect(app.getByRole('alert')).toContainText('Synthetic access rejection');
  await expect(app.locator('.sync-state')).toHaveText('1 pending');
  expect(await account.pb.collection('entries').getFullList()).toHaveLength(0);
  await navigate(app, 'More');
  app.once('dialog', d => d.accept());
  await app.getByRole('button', { name: 'Discard', exact: true }).click();
  await synced(app);
  await navigate(app, 'Logs'); await expect(app.locator('.logs li')).toHaveCount(0);
});

test('automatic sync on foreground/focus and periodic recovery after server rejection without sync buttons', async ({ app, account }) => {
  test.setTimeout(60000);
  await expect(app.getByRole('button', { name: /refresh.*sync|retry/i })).toHaveCount(0);
  await navigate(app, 'More');
  await expect(app.getByRole('button', { name: /refresh.*sync|retry/i })).toHaveCount(0);
  for (const event of ['visibilitychange', 'focus']) {
    const request = app.waitForRequest(request => request.method() === 'GET'
      && request.url().includes('/api/collections/entries/records'));
    await app.evaluate(event => {
      (event === 'visibilitychange' ? document : window).dispatchEvent(new Event(event));
    }, event);
    await request; await synced(app);
  }
  await navigate(app, 'Home');
  await app.route('**/api/collections/entries/records', route => route.request().method() === 'POST'
    ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Synthetic server unavailable', data: {} }) })
    : route.continue());
  await app.getByRole('button', { name: 'Wet', exact: true }).click();
  await expect(app.getByRole('alert')).toContainText('Sync will retry automatically');
  await expect(app.locator('.sync-state')).toHaveText('1 pending');
  await app.unroute('**/api/collections/entries/records');
  await expect(app.locator('.sync-state')).toHaveText('Up to date', { timeout: 35000 });
  await expect(app.getByRole('alert')).not.toBeVisible();
  const records = await account.pb.collection('entries').getFullList();
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({ kind: 'diaper', category: 'Wet' });
});

test('storage quota failure cannot silently lose a record, and recovery works', async ({ app, account }) => {
  await app.evaluate(user => {
    const original = Storage.prototype.setItem;
    Object.defineProperty(window, 'restoreTestStorage', { value: () => { Storage.prototype.setItem = original; } });
    Storage.prototype.setItem = function (key, value) {
      if (key === `babysteps:records:${user}`) throw new DOMException('Synthetic device quota exhausted', 'QuotaExceededError');
      original.call(this, key, value);
    };
  }, account.user);
  await app.getByRole('button', { name: 'Wet', exact: true }).click();
  await expect(app.getByRole('alert')).toContainText('Synthetic device quota exhausted');
  expect(await account.pb.collection('entries').getFullList()).toHaveLength(0);
  await app.evaluate(() => Reflect.get(window, 'restoreTestStorage')());
  await app.getByRole('button', { name: 'Wet', exact: true }).click(); await synced(app);
  expect(await account.pb.collection('entries').getFullList()).toHaveLength(1);
});

test('corrupt cache displays explicit error and refuses to overwrite unsynced storage', async ({ app, account }) => {
  const key = `babysteps:records:${account.user}`;
  await app.evaluate(key => localStorage.setItem(key, '{"entries":"corrupt","queue":[]}'), key);
  await app.reload();
  await expect(app.getByRole('alert')).toContainText('Stored BabySteps data is invalid');
  expect(await app.evaluate(key => localStorage.getItem(key), key)).toBe('{"entries":"corrupt","queue":[]}');
  expect(await account.pb.collection('entries').getFullList()).toHaveLength(0);
});
