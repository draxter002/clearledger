import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const demoPassword = process.env.DEMO_USER_PASSWORD;
if (!demoPassword) {
  throw new Error('DEMO_USER_PASSWORD must be configured before running Playwright E2E tests.');
}

test('analyst onboards, screens, and resolves a business case with an audit trail', async ({
  page,
}) => {
  const testId = randomUUID();
  const businessName = `E2E ClearLedger ${testId}`;
  const reviewNote = `E2E review note ${testId}`;

  await page.goto('/login');
  await page.getByLabel('Email address').fill('analyst1@clearledger.test');
  await page.getByLabel('Password').fill(demoPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.getByRole('link', { name: 'Businesses' }).click();
  await page.getByRole('button', { name: 'Start onboarding' }).click();
  await page.getByLabel('Legal business name').fill(businessName);
  await page.getByLabel('Country code').fill('KP');
  await page.getByLabel(/Tax/i).fill(`E2E-${testId}`);
  await page.getByLabel('Industry').fill('crypto_services');
  await page.getByLabel('Claimed annual revenue (USD)').fill('1500000');
  await page.getByRole('button', { name: 'Continue to owners' }).click();

  await page.getByRole('button', { name: 'Add owner' }).click();
  await page.getByLabel('Full name').fill(`E2E Owner ${testId}`);
  await page.getByLabel(/Nationality/).fill('KP');
  await page.getByLabel('Ownership percentage').fill('100');
  await page.getByRole('button', { name: 'Review' }).click();
  await expect(page.getByRole('heading', { name: 'Review and submit' })).toBeVisible();

  const createDraftResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/businesses' &&
      response.request().method() === 'POST',
  );
  const submitBusinessResponse = page.waitForResponse(
    (response) =>
      /\/api\/businesses\/[^/]+\/submit$/.test(new URL(response.url()).pathname) &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Submit for review' }).click();

  const createdDraft = await createDraftResponse;
  expect(createdDraft.status()).toBe(201);
  const business = (await createdDraft.json()) as { id: string };
  const submittedBusiness = await submitBusinessResponse;
  expect(submittedBusiness.status()).toBe(200);
  expect(await submittedBusiness.json()).toMatchObject({ id: business.id, status: 'pending' });

  await expect(page).toHaveURL(/\/businesses$/);
  await expect(page.getByRole('row', { name: new RegExp(businessName) })).toContainText(
    'Pending review',
  );

  const screeningResponse = await page.evaluate(async (businessId) => {
    const response = await fetch(`/api/businesses/${businessId}/screen`, { method: 'POST' });
    return {
      status: response.status,
      body: (await response.json()) as { riskAssessment?: { decision?: string } },
    };
  }, business.id);
  expect(screeningResponse.status).toBe(201);
  expect(screeningResponse.body.riskAssessment?.decision).toBe('review');

  await page.getByRole('link', { name: 'Cases' }).click();
  await page.getByLabel('Business').fill(businessName);
  const caseLink = page.getByRole('link', { name: businessName, exact: true });
  await expect(caseLink).toBeVisible();
  await caseLink.click();

  await expect(page.getByRole('heading', { name: businessName })).toBeVisible();
  await page.getByLabel('Add a note').fill(reviewNote);
  await page.getByRole('button', { name: 'Add note' }).click();
  await expect(page.getByText(reviewNote, { exact: true })).toBeVisible();

  await page.getByRole('combobox', { name: 'Status' }).selectOption('resolved');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('status')).toHaveText('Case changes saved.');

  const auditTrail = page.locator('section[aria-labelledby="case-audit-title"]');
  await expect(auditTrail.getByText('Case · Status Changed')).toBeVisible();
  await expect(auditTrail.getByText(/status: .*resolved/)).toBeVisible();
  await expect(auditTrail.getByText(reviewNote, { exact: true })).toBeVisible();
});
