import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.use({ trace: 'off', screenshot: 'off' });

test('manages versions, active links, rebuild, format downloads and delete confirmation', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('cad-native-view.locale', 'en'));
  const email = `versions-${Date.now()}@example.com`;
  await page.goto('/register');
  await page.getByLabel('Full name', { exact: true }).fill('Version UI test');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('version-test-password-123');
  await page.getByLabel('Confirm password', { exact: true }).fill('version-test-password-123');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('version-test-password-123');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Upload new drawing', exact: true }).click();
  await (await chooser).setFiles('tests/fixtures/migration-smoke.dxf');
  await expect(page.locator('.document-tab')).toContainText('migration-smoke.dxf');
  const fileId = page.url().split('/').pop()!;
  await page.goto('/files');
  const row = page.locator('.library-table tbody tr').first();
  await row.getByRole('button', { name: /V1/ }).click();
  let modal = page.getByRole('dialog', { name: 'Manage versions', exact: true });
  await expect(modal.locator('.version-row')).toHaveCount(1);
  const versionChooser = page.waitForEvent('filechooser');
  await modal.getByRole('button', { name: 'Upload new version', exact: true }).click();
  await (
    await versionChooser
  ).setFiles({
    name: 'version2.dxf',
    mimeType: 'application/octet-stream',
    buffer: await readFile('tests/fixtures/migration-smoke.dxf'),
  });
  await expect(modal.locator('.version-row')).toHaveCount(2);
  const v2 = modal.locator('.version-row').filter({ has: page.getByText('V2', { exact: true }) });
  await expect(v2).toContainText('Ready');
  await expect(modal.getByRole('status')).toHaveCount(0);
  await v2.getByRole('button', { name: 'Actions for V2', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Make active version', exact: true }).click();
  await expect(v2).toContainText('Active');
  await modal.screenshot({ path: 'test-results/versions-manage.png' });
  await modal
    .locator('.dialog-actions')
    .getByRole('button', { name: 'Close', exact: true })
    .click();
  await expect(row).toContainText('version2.dxf');
  await row.getByRole('button', { name: 'Actions for version2.dxf', exact: true }).click();
  await page
    .getByRole('menu', { name: 'Actions for version2.dxf', exact: true })
    .screenshot({ path: 'test-results/versions-actions.png' });
  await page.getByRole('menuitem', { name: 'Open', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/viewer/${fileId}$`));
  await expect(page.locator('.document-tab')).toContainText('version2.dxf');
  await page.goto('/files');
  await row.getByRole('button', { name: /V2/ }).click();
  modal = page.getByRole('dialog', { name: 'Manage versions', exact: true });
  const v1 = modal.locator('.version-row').filter({ has: page.getByText('V1', { exact: true }) });
  await v1.getByRole('button', { name: 'Actions for V1', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Open version', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/viewer/${fileId}\\?version=${fileId}$`));
  await expect(page.locator('.document-tab')).toContainText('migration-smoke.dxf');
  await page.reload();
  await expect(page.locator('.document-tab')).toContainText('migration-smoke.dxf');
  await expect(page).toHaveURL(new RegExp(`\\?version=${fileId}$`));
  await page.goto('/files');
  await row.getByRole('button', { name: /Actions for/ }).click();
  const rebuild = page.waitForResponse(
    (r) => r.url().endsWith('/rebuild') && r.request().method() === 'POST',
  );
  await page.getByRole('menuitem', { name: 'Rebuild file', exact: true }).click();
  expect((await rebuild).status()).toBe(202);
  await expect(row.locator('.file-status')).toHaveText('Ready');
  await row.getByRole('button', { name: /Actions for/ }).click();
  await page.getByRole('menuitem', { name: 'Download source', exact: true }).click();
  const downloadModal = page.getByRole('dialog', { name: 'Download drawing', exact: true });
  await downloadModal.locator('input[value="PDF"]').check();
  await downloadModal.screenshot({ path: 'test-results/versions-download.png' });
  const downloaded = page.waitForEvent('download');
  await downloadModal.getByRole('button', { name: 'Download source', exact: true }).click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toBe('version2.pdf');
  await file.saveAs('../cad-native-converter/out/version-export-qa.pdf');
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  expect(Buffer.concat(chunks).subarray(0, 5).toString()).toBe('%PDF-');
  await expect(downloadModal).not.toBeVisible();
  await row.getByRole('button', { name: /V2/ }).click();
  await v1.getByRole('button', { name: 'Actions for V1', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Delete version', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Delete version', exact: true });
  await confirm.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(modal.locator('.version-row')).toHaveCount(2);
  await v1.getByRole('button', { name: 'Actions for V1', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Delete version', exact: true }).click();
  await confirm.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(modal.locator('.version-row')).toHaveCount(1);
  await modal
    .locator('.dialog-actions')
    .getByRole('button', { name: 'Close', exact: true })
    .click();
  await row.getByRole('button', { name: /Actions for/ }).click();
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  const fileConfirm = page.getByRole('dialog', { name: 'Delete', exact: true });
  await expect(row).toBeVisible();
  await fileConfirm.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.locator('.library-table tbody tr')).toHaveCount(0);
});
