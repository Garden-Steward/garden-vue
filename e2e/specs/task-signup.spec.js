import { test, expect } from '@playwright/test';
import { API, api, nextEmail, loginCode, outbox, typeCode } from '../helpers.js';

const taskPage = async (request) => {
  const [task] = await api(request, '/api/garden-tasks?filters[title][$eq]=Mulch the swale&populate[0]=volunteers');
  return { task, url: `/gardens/franklin-bioswales/tasks/${task.id}` };
};

test('task sign-up by email: code sign-in, then signed up on the same page', async ({ page, request }) => {
  const { task, url } = await taskPage(request);
  // A fresh account (from the interest form), so no other spec's code throttle applies.
  const email = `tasker-${Date.now()}@example.com`;
  const [project] = await api(request, '/api/projects');
  await request.post(`${API}/api/projects/${project.id}/express-interest`, { data: { email } });
  const since = outbox().length;
  await page.goto(url);
  await page.getByRole('button', { name: 'Sign Up for This Task' }).click();

  const modal = page.locator('.phone-modal-content');
  await expect(modal).toContainText('Enter your phone or email');
  await modal.getByLabel('Phone or email').fill(email);
  await modal.getByRole('button', { name: 'Email me a code' }).click();

  // Hands off to the sign-in modal, which has already sent the code.
  const login = page.locator('.login-modal-content');
  await expect(login).toContainText('we emailed a 6-digit code to');
  await typeCode(page, loginCode(await nextEmail(email, since)));
  await expect(login).toHaveCount(0);
  await expect(page.getByText("You're Signed Up!")).toBeVisible();
  expect(page.url()).toContain(url);

  const [after] = await api(request, `/api/garden-tasks?filters[id][$eq]=${task.id}&populate[0]=volunteers`);
  expect(after.volunteers.length).toBe(task.volunteers.length + 1);
});

test('task sign-up by phone still uses the text flow', async ({ page, request }) => {
  const { url } = await taskPage(request);
  await page.goto(url);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: 'Sign Up for This Task' }).click();
  const modal = page.locator('.phone-modal-content');
  await modal.getByLabel('Phone or email').fill('5105550100');
  await expect(modal).toContainText('receive a text message');
  await modal.getByRole('button', { name: 'Sign Me Up' }).click();
  await expect(modal).toHaveCount(0);
});
