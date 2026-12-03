import fs from 'fs';
import path from 'path';

export const API = 'http://127.0.0.1:1337';
// Written by e2e/backend-server.cjs; Playwright runs from the repo root.
const OUTBOX = path.resolve('e2e/.outbox.jsonl');

/** Emails the local backend "sent", oldest first. */
export const outbox = () =>
  fs.readFileSync(OUTBOX, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

/** Wait for the next email to `to`, after `since` earlier ones. */
export async function nextEmail(to, since = 0, timeout = 10000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const hit = outbox().slice(since).find((m) => m.to === to);
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`no email to ${to}`);
}

export const firstLink = (mail) => mail.html.match(/href="([^"]+)"/)[1].replace(/&amp;/g, '&');
export const loginCode = (mail) => mail.html.match(/>(\d{6})</)[1];

export async function api(request, url) {
  const res = await request.get(API + url);
  return (await res.json()).data;
}

export async function typeCode(page, code) {
  await page.locator('.login-otp-digit').first().click();
  await page.keyboard.type(code);
}
