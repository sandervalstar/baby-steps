import { chromium } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { test, expect, dateInput, dismiss, navigate, openForm, submitEntry, synced, signIn } from './fixtures';

async function photo(page: Page, color: string) {
  const data = await page.evaluate(color => {
    const canvas = document.createElement('canvas'); canvas.width = 32; canvas.height = 32;
    const context = canvas.getContext('2d')!; context.fillStyle = color; context.fillRect(0, 0, 32, 32);
    return canvas.toDataURL('image/png').split(',')[1];
  }, color);
  return Buffer.from(data, 'base64');
}
const attachment = (page: Page) => page.getByLabel('Photo or video (stays on this device)', { exact: true });
const localMediaSize = (page: Page, user: string, entry: string) => page.evaluate(async ({ user, entry }) => {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('babysteps-media'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<number>((resolve, reject) => {
      const request = database.transaction('media').objectStore('media').get(`${user}:${entry}`);
      request.onsuccess = () => resolve(request.result?.blob.size ?? request.result?.blob.byteLength ?? 0); request.onerror = () => reject(request.error);
    });
  } finally { database.close(); }
}, { user, entry });

test('local photos: large upload, reload, download, replacement, removal/undo and other-device placeholder', async ({ app, account, browser }, info) => {
  const image = await photo(app, '#538473');
  const largeImage = Buffer.concat([image, Buffer.alloc(12 * 1024 * 1024)]);
  const requestSizes: number[] = [];
  app.on('request', request => { if (request.url().includes('/api/collections/entries/records') && ['POST', 'PATCH'].includes(request.method())) requestSizes.push(request.postDataBuffer()?.length || 0); });
  await openForm(app, 'Milestone');
  await app.getByLabel('Title', { exact: true }).fill('Synthetic photo');
  await app.getByLabel('When', { exact: true }).fill(dateInput(1));
  await attachment(app).setInputFiles({ name: 'synthetic-large.png', mimeType: 'image/png', buffer: largeImage });
  await app.getByLabel('Google Photos sharing link (optional)', { exact: true }).fill('https://photos.app.goo.gl/synthetic-test-link');
  await submitEntry(app);
  const entry = (await account.pb.collection('entries').getFullList())[0];
  expect(entry.hasLocalMedia).toBe(true);
  expect(JSON.stringify(entry)).not.toContain('blob:');
  expect(requestSizes.every(n => n < 10000)).toBe(true);
  expect(await localMediaSize(app, account.user, entry.id)).toBe(largeImage.length);
  await navigate(app, 'Home');
  await expect(app.getByRole('img', { name: 'Synthetic photo', exact: true })).toBeVisible();
  await expect.poll(() => app.getByRole('img', { name: 'Synthetic photo', exact: true }).evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(32);
  await expect(app.getByRole('link', { name: 'View in Google Photos', exact: true })).toHaveAttribute('rel', 'noopener noreferrer');
  await app.reload(); await synced(app);
  await expect(app.getByRole('img', { name: 'Synthetic photo', exact: true })).toBeVisible();
  const downloadPromise = app.waitForEvent('download');
  await app.getByRole('link', { name: 'Download local attachment', exact: true }).click();
  const download = await downloadPromise, path = info.outputPath('attachment.png');
  await download.saveAs(path); expect(await readFile(path)).toEqual(largeImage);
  const otherContext = await browser.newContext({ baseURL: 'http://127.0.0.1:4180' });
  try {
    const otherPage = await otherContext.newPage(); await signIn(otherPage, account);
    await expect(otherPage.getByText('Photo/video is stored on the device where it was added.', { exact: true })).toBeVisible();
    await expect(otherPage.getByRole('img', { name: 'Synthetic photo', exact: true })).toHaveCount(0);
    await expect(otherPage.getByRole('link', { name: 'View in Google Photos', exact: true })).toBeVisible();
  } finally { await otherContext.close(); }
  const second = await photo(app, '#ed9753');
  await app.getByRole('button', { name: 'Edit milestone: Synthetic photo', exact: true }).click();
  await attachment(app).setInputFiles({ name: 'replacement.png', mimeType: 'image/png', buffer: second });
  await submitEntry(app);
  expect((await account.pb.collection('entries').getOne(entry.id)).mediaRevision).not.toBe(entry.mediaRevision);
  await expect(app.getByRole('link', { name: 'Download local attachment', exact: true })).toHaveAttribute('download', 'replacement.png');
  await dismiss(app);
  await app.getByRole('button', { name: 'Edit milestone: Synthetic photo', exact: true }).click();
  await app.getByRole('checkbox', { name: 'Remove the existing local attachment', exact: true }).check();
  await submitEntry(app);
  await expect(app.getByRole('img', { name: 'Synthetic photo', exact: true })).toHaveCount(0);
  expect(await localMediaSize(app, account.user, entry.id)).toBe(0);
  await app.getByRole('button', { name: 'Undo', exact: true }).click(); await synced(app);
  await expect(app.getByRole('img', { name: 'Synthetic photo', exact: true })).toBeVisible();
  expect(await localMediaSize(app, account.user, entry.id)).toBe(second.length);
});

test('milestone chronology changes after backdating and undo, with no social controls', async ({ richApp: app, account }) => {
  await expect(app.locator('.milestone-post h3')).toHaveText(['A little giggle', 'Found those little hands', 'First big smile', 'A new discovery']);
  await app.getByRole('button', { name: 'Edit milestone: A little giggle', exact: true }).click();
  await app.getByLabel('When', { exact: true }).fill(dateInput(29));
  await submitEntry(app); await navigate(app, 'Home');
  await expect(app.locator('.milestone-post h3')).toHaveText(['Found those little hands', 'First big smile', 'A new discovery', 'A little giggle']);
  await app.getByRole('button', { name: 'Edit milestone: A little giggle', exact: true }).click();
  await app.getByLabel('When', { exact: true }).fill(dateInput(1));
  await submitEntry(app);
  await app.getByRole('button', { name: 'Undo', exact: true }).click(); await synced(app);
  await expect(app.locator('.milestone-post h3').last()).toHaveText('A little giggle');
  expect(await account.pb.collection('entries').getFullList({ filter: 'kind = "milestone"' })).toHaveLength(4);
  await expect(app.locator('.milestones').getByRole('button', { name: /like|comment|follow|share/i })).toHaveCount(0);
});

test('unsupported attachments and non-Google HTTPS links fail explicitly without creating records', async ({ app, account }) => {
  await openForm(app, 'Milestone'); await app.getByLabel('Title', { exact: true }).fill('Rejected media');
  await attachment(app).setInputFiles({ name: 'not-media.txt', mimeType: 'text/plain', buffer: Buffer.from('synthetic text') });
  await app.getByRole('button', { name: 'Save record', exact: true }).click();
  await expect(app.locator('.dialog').getByRole('alert')).toContainText('Choose a JPG');
  expect(await account.pb.collection('entries').getFullList()).toHaveLength(0);
  await attachment(app).setInputFiles([]);
  for (const url of ['http://photos.google.com/example', 'https://example.test/image', 'https://photos.google.com.example.test/image', 'https://photos.google.com@example.test/image']) {
    await app.getByLabel('Google Photos sharing link (optional)', { exact: true }).fill(url);
    await app.getByRole('button', { name: 'Save record', exact: true }).click();
    await expect(app.locator('.dialog').getByRole('alert')).toContainText('Google Photos');
    expect(await account.pb.collection('entries').getFullList()).toHaveLength(0);
  }
});

test('local video playback/reload and corrupt video download fallback', async ({ app, account }) => {
  const generator = await chromium.launch();
  let buffer: Buffer;
  try {
    const page = await generator.newPage();
    const data = await page.evaluate(async () => {
      const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 64;
      const context = canvas.getContext('2d')!, stream = canvas.captureStream(10);
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' }), chunks: Blob[] = [];
      const done = new Promise<string>((resolve, reject) => {
        recorder.ondataavailable = event => chunks.push(event.data);
        recorder.onerror = () => reject(new Error('Synthetic video recorder failed'));
        recorder.onstop = () => {
          const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(new Blob(chunks, { type: 'video/webm' }));
        };
      });
      recorder.start();
      for (let i = 0; i < 10; i++) {
        context.fillStyle = i % 2 ? '#538473' : '#ed9753'; context.fillRect(0, 0, 64, 64);
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      recorder.stop(); stream.getTracks().forEach(track => track.stop());
      return done;
    });
    buffer = Buffer.from(data, 'base64');
  } finally { await generator.close(); }
  await openForm(app, 'Milestone'); await app.getByLabel('Title', { exact: true }).fill('Synthetic video');
  await attachment(app).setInputFiles({ name: 'synthetic.webm', mimeType: 'video/webm', buffer });
  await submitEntry(app); await navigate(app, 'Home');
  await expect(app.locator('.milestones video')).toBeVisible();
  const supported = await app.locator('.milestones video').evaluate(video => Boolean((video as HTMLVideoElement).canPlayType('video/webm; codecs="vp8"')));
  if (supported) {
    await app.locator('.milestones video').evaluate(async video => { (video as HTMLVideoElement).muted = true; await (video as HTMLVideoElement).play(); });
    await expect.poll(() => app.locator('.milestones video').evaluate(video => (video as HTMLVideoElement).readyState)).toBeGreaterThanOrEqual(2);
    await expect.poll(() => app.locator('.milestones video').evaluate(video => (video as HTMLVideoElement).currentTime)).toBeGreaterThan(0);
  } else await expect(app.locator('.milestones').getByRole('alert')).toContainText('cannot play');
  await app.reload(); await synced(app);
  await expect(app.locator('.milestones video')).toBeVisible();
  await app.getByRole('button', { name: 'Edit milestone: Synthetic video', exact: true }).click();
  await attachment(app).setInputFiles({ name: 'corrupt.mp4', mimeType: 'video/mp4', buffer: Buffer.from('Synthetic deliberately invalid video') });
  await submitEntry(app);
  await expect(app.locator('.milestones').getByRole('alert')).toContainText('Download it to play in another app');
  await expect(app.getByRole('link', { name: 'Download local attachment', exact: true })).toHaveAttribute('download', 'corrupt.mp4');
  expect((await account.pb.collection('entries').getFullList())[0].hasLocalMedia).toBe(true);
});
