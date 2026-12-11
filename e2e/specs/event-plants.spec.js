import { test, expect } from '@playwright/test';
import { API, nextEmail, loginCode, outbox, typeCode } from '../helpers.js';

// Seeded by e2e/backend-server.cjs: "Sunchoke Harvest" has the Sunchoke plant
// attached, "Mulch Morning" has none.
const findEvent = async (request, title) => {
  const body = await (await request.get(`${API}/api/volunteer-days/public`)).json();
  const list = Array.isArray(body) ? body : body.data;
  return list.find((e) => e.title === title);
};
const eventId = async (request, title) => (await findEvent(request, title)).id;

test('an event with plants attached shows them, linked to the plant page', async ({ page, request }) => {
  await page.goto(`/d/${await eventId(request, 'Sunchoke Harvest')}`);
  const section = page.getByTestId('event-plants');
  await expect(section.getByRole('heading')).toHaveText("Plants we'll work with");
  const card = section.getByRole('link', { name: /Sunchoke/ });
  await expect(card).toContainText('Helianthus tuberosus');
  await expect(card).toHaveAttribute('href', '/plants/sunchoke');
});

test('an event with no plants has no plants section', async ({ page, request }) => {
  await page.goto(`/d/${await eventId(request, 'Mulch Morning')}`);
  await expect(page.getByRole('heading', { name: 'About this day' }).or(page.locator('h1')).first()).toBeVisible();
  await expect(page.getByTestId('event-plants')).toHaveCount(0);
});

test('a manager attaches a plant in the event editor and it shows on the event page', async ({ page, request }) => {
  const { id, documentId } = await findEvent(request, 'Mulch Morning');
  const email = 'event-manager@example.com';
  const since = outbox().length;

  await page.goto('/login');
  await page.getByRole('button', { name: /Sign in with phone or email/ }).click();
  const login = page.locator('.login-modal-content');
  await login.getByLabel('Phone or email').fill(email);
  await login.getByRole('button', { name: 'Email me a code' }).click();
  await typeCode(page, loginCode(await nextEmail(email, since)));
  await expect(login).toHaveCount(0);

  await page.goto(`/manage/events/${id}/edit`);
  await expect(page.getByText('No plants attached.')).toBeVisible();
  await page.getByLabel('Search the plants database').fill('sunch');
  await page.getByRole('button', { name: /Sunchoke/ }).click();
  await expect(page.getByTestId('event-plants-linked')).toContainText('Sunchoke');
  const save = page.getByRole('button', { name: 'Save Event' });
  // Auto-save may beat the click; either way the button settles disabled.
  if (await save.isEnabled()) await save.click();
  await expect(save).toBeDisabled();

  // Saving re-publishes the event under a new numeric id; the documentId is stable.
  await page.goto(`/d/${documentId}`);
  await expect(page.getByTestId('event-plants').getByRole('link', { name: /Sunchoke/ })).toBeVisible();
});
