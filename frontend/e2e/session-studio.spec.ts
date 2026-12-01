import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('previews an individual AI field and keeps manual text until explicit acceptance', async ({ page, baseURL }) => {
  const origin = baseURL ?? '';
  const auth = await page.request.post('/api/v1/auth/login', { headers: { Origin: origin },
    data: { username: process.env.E2E_OWNER_USERNAME, password: process.env.E2E_OWNER_PASSWORD } });
  expect(auth.ok()).toBe(true);
  const headers = { Origin: origin, 'X-CSRF-Token': (await auth.json()).data.csrfToken as string };
  const response = await page.request.post('/api/v1/projects', { headers, data: { name: 'Studio ' + randomUUID() } });
  expect(response.status()).toBe(201);
  const projectId = (await response.json()).data.id as string;
  await page.route('**/api/v1/integrations/status', route => route.fulfill({ json: {
    data: { github: { authenticated: false, branchWritesConfigured: false }, ai: { configured: true } },
  } }));
  await page.route('**/api/v1/ai/session-proposals', route => {
    const input = route.request().postDataJSON();
    expect(input).toMatchObject({ notes: 'Traced the date boundary.' });
    const title = { text: 'Date boundary proposal', evidenceIds: ['note-1'], basis: 'observed' };
    const proposals = input.field === 'title' ? { title } : { title, technicalDecisions: { ...title, text: 'Kept date-only input.' } };
    return route.fulfill({ json: { data: { receipt: 'browser-fixture', contextWarnings: [], proposals } } });
  });
  await page.goto('/sessions/new?projectId=' + projectId);
  await page.getByLabel('Session title').fill('My manual title');
  await page.getByLabel('Work summary').fill('Review the calendar edge.');
  await page.getByLabel('Duration in minutes').fill('27');
  await page.getByText('AI-assisted documentation', { exact: true }).click();
  await page.getByLabel('Notes for AI').fill('Traced the date boundary.');
  await page.getByRole('button', { name: 'Regenerate title' }).click();
  await expect(page.getByText('Date boundary proposal', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Session title')).toHaveValue('My manual title');
  await page.getByRole('button', { name: 'Use title' }).click();
  await expect(page.getByLabel('Session title')).toHaveValue('Date boundary proposal');
  await expect(page.getByLabel('Work summary')).toHaveValue('Review the calendar edge.');
  await expect(page.getByLabel('Duration in minutes')).toHaveValue('27');
  if (process.env.E2E_CAPTURE) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: 'test-results/session-studio-release.png', fullPage: true });
  }
  await expect(page.getByLabel('Project', { exact: true })).toBeDisabled();
  await expect(page.getByLabel('Session date')).toBeDisabled();
  await page.getByRole('button', { name: 'Undo applied proposals' }).click();
  await expect(page.getByLabel('Session title')).toHaveValue('My manual title');
  await expect(page.getByLabel('Project', { exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Generate proposals', exact: true }).click();
  await page.getByRole('button', { name: 'Use title', exact: true }).click();
  await page.getByRole('button', { name: 'Use technical decisions', exact: true }).click();
  await expect(page.getByLabel('Technical decisions')).toHaveValue('Kept date-only input.');
  await page.getByRole('button', { name: 'Undo applied proposals' }).click();
  await expect(page.getByLabel('Technical decisions')).toHaveValue('');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved.', { exact: true })).toBeVisible();
  const saved = await page.request.get('/api/v1' + new URL(page.url()).pathname);
  expect((await saved.json()).data).toMatchObject({ title: 'My manual title', durationMinutes: 27, status: 'draft' });
});
