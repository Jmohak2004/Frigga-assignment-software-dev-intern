import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const inDays = (days) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

async function register(page) {
  await page.goto('/register');
  await page.getByLabel('Name', { exact: true }).fill('Asha');
  await page.getByLabel('Email').fill(`${randomUUID()}@example.com`);
  await page.getByLabel('Password').fill('correct horse battery');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Nothing is being tracked yet.')).toBeVisible();
}

async function addItem(page, { name, expiresOn }) {
  await page
    .getByRole('link', { name: /^Add (item|your first item)$/ })
    .first()
    .click();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Expires on').fill(expiresOn);
  await page.getByRole('button', { name: 'Add item' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

test('an item goes from due, to renewed, to deleted', async ({ page }) => {
  await register(page);
  await addItem(page, { name: 'API certificate', expiresOn: inDays(5) });
  await expect(page.getByText('5 days left')).toBeVisible();

  await page.getByLabel('New expiry date').fill(inDays(100));
  await page.getByLabel('Note (optional)').fill('Rotated by Asha');
  await page.getByRole('button', { name: 'Record renewal' }).click();
  await expect(page.getByText('100 days left')).toBeVisible();
  await expect(page.getByText(/Rotated by Asha/)).toBeVisible();

  await page.getByRole('link', { name: 'Edit' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Public API certificate');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: 'Public API certificate' })).toBeVisible();

  await page.getByRole('button', { name: 'Delete' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Delete item' }).click();
  await expect(page.getByText('Nothing is being tracked yet.')).toBeVisible();
});

test('filters live in the URL and survive a refresh and Back', async ({ page }) => {
  await register(page);
  await addItem(page, { name: 'Old token', expiresOn: inDays(-2) });
  await page.getByRole('link', { name: 'Back to renewals' }).click();
  await addItem(page, { name: 'Fresh domain', expiresOn: inDays(300) });
  await page.getByRole('link', { name: 'Back to renewals' }).click();

  await page.getByRole('button', { name: 'Expired' }).click();
  await expect(page.getByText('Fresh domain')).toBeHidden();
  await page.reload();
  await expect(page.getByText('Old token')).toBeVisible();
  await expect(page.getByText('Fresh domain')).toBeHidden();
  await page.goBack();
  await expect(page.getByText('Fresh domain')).toBeVisible();

  await page.getByRole('searchbox').fill('fresh');
  await page.getByRole('searchbox').press('Enter');
  await expect(page.getByText('Old token')).toBeHidden();
});

test('a tab left open cannot overwrite a newer renewal', async ({ page, context }) => {
  await register(page);
  await addItem(page, { name: 'Shared key', expiresOn: inDays(5) });
  const stale = await context.newPage();
  await stale.goto(page.url());
  await expect(stale.getByText('5 days left')).toBeVisible();

  await page.getByLabel('New expiry date').fill(inDays(100));
  await page.getByRole('button', { name: 'Record renewal' }).click();
  await expect(page.getByText('100 days left')).toBeVisible();

  await stale.getByLabel('New expiry date').fill(inDays(50));
  await stale.getByRole('button', { name: 'Record renewal' }).click();
  await expect(stale.getByRole('alert')).toContainText('has changed since you opened it');
  await stale.getByRole('button', { name: 'Reload' }).click();
  await expect(stale.getByText('100 days left')).toBeVisible();
});

test('signed-out visitors are sent to sign in, then back', async ({ page }) => {
  await page.goto('/items/new');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.getByLabel('Email').fill('demo@example.com');
  await page.getByLabel('Password').fill('demo-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Add item' })).toBeVisible();

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

test('pages fit the screen and log no errors', async ({ page }) => {
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    // The browser itself logs the 401 that tells the app nobody is signed in yet.
    if (message.type() === 'error' && !message.text().includes('401'))
      problems.push(message.text());
  });
  await register(page);
  await addItem(page, { name: 'x'.repeat(120), expiresOn: inDays(5) });
  const itemUrl = page.url();

  for (const url of ['/', itemUrl, `${itemUrl}/edit`]) {
    await page.goto(url);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${url} scrolls sideways`).toBe(0);
  }
  expect(problems).toEqual([]);
});
