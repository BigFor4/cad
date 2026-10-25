import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';

// Credentials stay in memory; login diagnostics never record trace payloads.
test.use({ trace: 'off' });

test('localhost login preserves auth error status through the Docker module entry point', async ({
  page,
}) => {
  await page.goto('http://localhost:5173/login');
  await page.locator('.locale-selector').selectOption('en');
  const session = await page.request.get('http://localhost:5173/cad-api/auth/me');
  expect(session.status()).toBe(401);
  expect((await session.json()).error.code).toBe('UNAUTHORIZED');

  await page
    .getByLabel('Email', { exact: true })
    .fill(`invalid-${randomBytes(12).toString('hex')}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill(randomBytes(24).toString('hex'));
  const pending = page.waitForResponse(
    (response) =>
      response.url().endsWith('/cad-api/auth/login') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const response = await pending;
  expect(response.status()).toBe(401);
  expect((await response.json()).error.code).toBe('INVALID_CREDENTIALS');
  await expect(page.getByRole('alert')).toHaveText('Incorrect email or password.');
  await page.getByLabel('Password', { exact: true }).fill('');
  await page.screenshot({ path: 'test-results/localhost-login-after.png', fullPage: true });

  const csrf = await page.request.post('http://localhost:5173/cad-api/auth/login', { data: {} });
  expect(csrf.status()).toBe(403);
  expect((await csrf.json()).error.code).toBe('CSRF_REJECTED');
  const invalid = await page.request.post('http://localhost:5173/cad-api/auth/login', {
    headers: { 'X-CAD-Request': '1' },
    data: { email: 'invalid' },
  });
  expect(invalid.status()).toBe(400);
  expect((await invalid.json()).error.code).toBe('INVALID_EMAIL');
});
