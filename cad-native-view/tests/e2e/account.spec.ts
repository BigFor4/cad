import { expect, test } from '@playwright/test';
import { accountTranslations } from '../../src/i18n/account';
import { authTranslations } from '../../src/i18n/auth';

test('switches all account pages across every supported locale and persists the choice', async ({
  page,
}) => {
  await page.goto('/login');
  for (const [code, texts] of Object.entries(accountTranslations)) {
    await page.locator('.locale-selector').selectOption(code);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(texts['account.login']);
    await expect(
      page.getByLabel(authTranslations[code]['auth.emailOrUsername'], { exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: texts['account.register'], exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(texts['account.register']);
    await expect(page.getByLabel(texts['account.confirm'], { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.locator('.locale-selector')).toHaveValue(code);
    await page.getByRole('button', { name: texts['account.backLogin'], exact: true }).click();
    await page.getByRole('button', { name: texts['account.forgot'], exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(texts['account.forgot']);
    await page.getByRole('button', { name: texts['account.backLogin'], exact: true }).click();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.locale-selector')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('registers, signs in, uploads, opens the library modal and reopens after refresh', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('cad-native-view.locale', 'en'));
  await page.goto('/register');
  const email = `ui-${Date.now()}@example.com`;
  await page.getByLabel('Full name', { exact: true }).fill('CAD UI Test');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('test-password-123');
  await page.getByLabel('Confirm password', { exact: true }).fill('test-password-123');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Email or username', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('test-password-123');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Drawing library' })).toBeVisible();
  const fileChooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Upload new drawing', exact: true }).click();
  await (await fileChooser).setFiles('tests/fixtures/migration-smoke.dxf');
  await expect(page).toHaveURL(/\/viewer\/[a-f0-9]{32}$/);
  await expect(page.locator('canvas').first()).toBeVisible();
  await page.reload();
  await expect(page.locator('.document-tab')).toContainText('migration-smoke.dxf');
  await page.keyboard.press('Control+o');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(
    page.getByRole('dialog').getByText('migration-smoke.dxf', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('dialog').getByRole('button', { name: 'Upload new drawing' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('.workspace-account-menu summary').click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});
