import { test, expect } from '@playwright/test';
import { API, nextEmail, loginCode, outbox, typeCode } from '../helpers.js';

const openSignIn = async (page) => {
  await page.goto('/login');
  await page.getByRole('button', { name: /Sign in with phone or email/ }).click();
  return page.locator('.login-modal-content');
};

test('one field takes a phone or an email', async ({ page }) => {
  const modal = await openSignIn(page);
  await expect(modal.getByRole('heading')).toHaveText('Sign in');
  const field = modal.getByLabel('Phone or email');
  await field.fill('5105550100');
  await expect(field).toHaveValue('(510) 555-0100');
  await expect(modal.getByRole('button', { name: 'Text me a code' })).toBeEnabled();
  await field.fill('Someone@Example.com');
  await expect(field).toHaveValue('Someone@Example.com');
  await expect(modal.getByRole('button', { name: 'Email me a code' })).toBeEnabled();
});

test('an interest-form account signs in with an emailed code', async ({ page, request }) => {
  const email = `soft-${Date.now()}@example.com`;
  const projects = await (await request.get(`${API}/api/projects`)).json();
  await request.post(`${API}/api/projects/${projects.data[0].id}/express-interest`, { data: { email } });
  const since = outbox().length;

  const modal = await openSignIn(page);
  await modal.getByLabel('Phone or email').fill(email);
  await modal.getByRole('button', { name: 'Email me a code' }).click();
  await expect(modal).toContainText('we emailed a 6-digit code to');
  await typeCode(page, loginCode(await nextEmail(email, since)));
  await expect(modal).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('user'))?.email)).toBe(email);
});

test('phone reaches the text-code step; password is still offered', async ({ page }) => {
  const modal = await openSignIn(page);
  await modal.getByLabel('Phone or email').fill('5105550100');
  await modal.getByRole('button', { name: 'Text me a code' }).click();
  await expect(modal).toContainText('we texted a 6-digit code to');
  await modal.getByRole('button', { name: 'Try another way' }).click();
  await expect(modal.getByRole('heading')).toHaveText('Sign in with a password');
});
