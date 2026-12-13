import { test as base, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import PocketBase, { BaseAuthStore } from 'pocketbase';
import { seedEntries } from '../../scripts/demo-data.mjs';

export const API = 'http://127.0.0.1:8092';
export type Account = { pb: PocketBase; email: string; password: string; user: string; baby: string };
export async function createAccount(): Promise<Account> {
  const pb = new PocketBase(API, new BaseAuthStore());
  const email = `ui-${crypto.randomUUID()}@example.test`, password = crypto.randomUUID();
  await pb.collection('users').create({ name: 'UI test caregiver', email, password, passwordConfirm: password });
  await pb.collection('users').authWithPassword(email, password);
  const user = pb.authStore.record!.id;
  const baby = await pb.collection('babies').create({ name: 'UI baby', birthday: new Date(Date.now() - 84 * 86400000).toISOString(), owner: user });
  return { pb, email, password, user, baby: baby.id };
}
export async function signIn(page: Page, account: Account) {
  await page.goto('/');
  await page.getByLabel('Email', { exact: true }).fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Bottle feed', exact: true })).toBeVisible();
  await synced(page);
}
export const test = base.extend<{ account: Account; app: Page; richApp: Page }>({
  account: async ({}, use) => { await use(await createAccount()); },
  app: async ({ page, account }, use, info) => {
    const errors: string[] = [], consoleErrors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
    await signIn(page, account);
    await use(page);
    expect(errors, 'Unexpected browser exceptions').toEqual([]);
    if (!/validation|invalid|rejection|quota|corrupt|unsupported|reset|caregiver invitations|production PWA/.test(info.title)) {
      expect(consoleErrors, 'Unexpected browser console errors').toEqual([]);
    }
  },
  richApp: async ({ page, account }, use, info) => {
    await seedEntries(account.pb, account.baby);
    const errors: string[] = [], consoleErrors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
    await signIn(page, account);
    await use(page);
    expect(errors, 'Unexpected browser exceptions').toEqual([]);
    if (!/validation|invalid|rejection|quota|corrupt|unsupported|reset|caregiver invitations|production PWA/.test(info.title)) {
      expect(consoleErrors, 'Unexpected browser console errors').toEqual([]);
    }
  },
});
export { expect };
test.afterEach(async ({ page }, info) => {
  if (info.status !== info.expectedStatus && !page.isClosed()) {
    const state = await page.evaluate(() => ({
      online: navigator.onLine,
      sync: document.querySelector('.sync-state')?.textContent,
      errors: [...document.querySelectorAll('.error')].map(e => e.textContent),
      modals: document.querySelectorAll('ion-modal').length,
      controller: Boolean(navigator.serviceWorker.controller),
    }));
    await info.attach('browser-state', { body: JSON.stringify(state), contentType: 'application/json' });
  }
});
export async function synced(page: Page) {
  await expect(page.locator('.sync-state')).toHaveText('Up to date', { timeout: 15000 });
}
export async function dismiss(page: Page) {
  const button = page.getByRole('button', { name: 'Dismiss notification', exact: true });
  if (await button.isVisible()) await button.click();
}
export async function navigate(page: Page, name: 'Home' | 'Logs' | 'Reports' | 'More') {
  await dismiss(page);
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name, exact: true }).click();
}
export async function openForm(page: Page, name: string) {
  await navigate(page, 'More');
  await page.locator('.feature-grid').getByRole('button', { name, exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
}
export async function submitEntry(page: Page) {
  await page.locator('.dialog').getByRole('button', { name: 'Save record', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await synced(page);
}
export const dateInput = (offset = 0, hour = 10) => {
  const d = new Date(); d.setDate(d.getDate() - offset); d.setHours(hour, 0, 0, 0);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00`;
};
