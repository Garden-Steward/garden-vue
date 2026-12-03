import { test, expect } from '@playwright/test';
import { api, nextEmail, firstLink, outbox } from '../helpers.js';

const PROJECT = '/gardens/franklin-bioswales/p/franklin-10th-11th';

test('signed-out interest: email link confirms project and garden', async ({ page, request }) => {
  const email = `interest-${Date.now()}@example.com`;
  const since = outbox().length;
  await page.goto(PROJECT);
  const btn = page.locator('.project-interest-btn').first();
  await expect(btn).toContainText("I'm interested");
  const before = (await api(request, '/api/projects?populate[0]=interested'))[0].interested.length;

  await btn.click();
  const modal = page.locator('.int-modal');
  await expect(modal.getByText("I'm interested in all happenings at Franklin Bioswales")).toBeVisible();
  await modal.getByPlaceholder('Email *').fill(email);
  await modal.locator('input[type="checkbox"]').check();
  await modal.getByRole('button', { name: 'Stay in the loop' }).click();
  await expect(modal).toContainText('Check your email');
  await modal.getByRole('button', { name: 'Got it' }).click();

  // Nothing attached until the link is clicked; the button waits.
  expect((await api(request, '/api/projects?populate[0]=interested'))[0].interested).toHaveLength(before);
  await expect(btn).toContainText('Check your email');
  await btn.click();
  await expect(page.locator('.int-modal')).toHaveCount(0);

  const link = firstLink(await nextEmail(email, since));
  expect(link).toContain(`${PROJECT}?`);
  expect(link).toContain('g=1');
  await page.goto(link.replace('https://steward.garden', ''));
  await expect(page.getByText('Email verified')).toBeVisible();
  await expect(btn).toContainText("You're in");
  await expect(btn.locator('.project-interest-count')).toHaveText(String(before + 1));
  expect(page.url()).not.toContain('confirm=');

  const project = (await api(request, '/api/projects?populate[0]=interested'))[0];
  const userId = project.interested.at(-1).id;
  const garden = (await api(request, '/api/gardens?filters[slug][$eq]=franklin-bioswales&populate[0]=volunteers'))[0];
  expect(garden.volunteers.map((v) => v.id)).toContain(userId);

  await page.reload();
  await expect(btn).toContainText("You're in");
  await btn.click();
  await expect(page.locator('.int-modal')).toHaveCount(0);

  // Single-use link.
  await page.goto(link.replace('https://steward.garden', ''));
  await expect(page.getByText(/invalid or has expired/)).toBeVisible();
});
