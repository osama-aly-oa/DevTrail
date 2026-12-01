import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { test } from './owner-fixture';

async function createStudioProject(page: Page, headers: Record<string, string>) {
  const response = await page.request.post('/api/v1/projects', { headers, data: { name: 'Studio ' + randomUUID() } });
  expect(response.status()).toBe(201);
  return (await response.json()).data.id as string;
}

test('previews an individual AI field and keeps manual text until explicit acceptance', async ({ page, ownerHeaders }) => {
  const projectId = await createStudioProject(page, ownerHeaders);
  await page.route('**/api/v1/integrations/status', route => route.fulfill({ json: {
    data: { github: { authenticated: false, branchWritesConfigured: false }, ai: { configured: true } },
  } }));
  await page.route('**/api/v1/ai/session-proposals', route => {
    const input = route.request().postDataJSON();
    expect(input).toMatchObject({ notes: 'Traced the date boundary.' });
    expect(input.githubSelection).toBeUndefined();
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
  await page.getByLabel('Generate for').selectOption('title');
  const regenerateTitle = page.getByRole('button', { name: 'Regenerate title' });
  await regenerateTitle.click();
  await expect(page.getByText('Date boundary proposal', { exact: true })).toBeVisible();
  const preview = page.getByRole('region', { name: 'Proposal preview' });
  await expect(preview.getByText('My manual title', { exact: true })).toBeVisible();
  await expect(preview.getByText('Sources · Your notes', { exact: true })).toBeVisible();
  if (process.env.E2E_CAPTURE) {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.screenshot({ path: 'test-results/session-studio-release.png', fullPage: true });
  }
  await preview.getByRole('button', { name: 'Keep current title' }).click();
  await expect(preview).toHaveCount(0);
  await expect(page.getByLabel('Session title')).toHaveValue('My manual title');
  await regenerateTitle.click();
  await page.getByRole('button', { name: 'Use title' }).click();
  await expect(page.getByLabel('Session title')).toHaveValue('Date boundary proposal');
  await expect(page.getByLabel('Work summary')).toHaveValue('Review the calendar edge.');
  await expect(page.getByLabel('Duration in minutes')).toHaveValue('27');
  await expect(page.getByLabel('Project', { exact: true })).toBeDisabled();
  await expect(page.getByLabel('Session date')).toBeDisabled();
  await page.getByRole('button', { name: 'Undo applied proposals' }).click();
  await expect(page.getByLabel('Session title')).toHaveValue('My manual title');
  await expect(page.getByLabel('Project', { exact: true })).toBeEnabled();
  await page.getByLabel('Generate for').selectOption('');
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
  await page.goto('/sessions?projectId=' + projectId + '&status=draft');
  await page.getByRole('link', { name: 'Continue draft' }).click();
  await expect(page.getByLabel('Session title')).toHaveValue('My manual title');
});

test('clears the old commit scope after branch creation and retries discovery without recreating the branch', async ({ page, ownerHeaders }) => {
  const projectId = await createStudioProject(page, ownerHeaders);
  const repositoryRoute = '**/api/v1/github/repositories/' + projectId;
  const sha = 'a'.repeat(40);
  let branchCreations = 0;
  let newBranchDiscoveries = 0;
  await page.route('**/api/v1/integrations/status', route => route.fulfill({ json: {
    data: { github: { authenticated: true, branchWritesConfigured: true }, ai: { configured: false } },
  } }));
  await page.route(repositoryRoute, route => route.fulfill({ json: {
    data: { owner: 'fixture', name: 'branch-context', repositoryId: '101', bindingRevision: 1 },
  } }));
  await page.route(repositoryRoute + '/branches?*', route => route.fulfill({ json: { data: {
    defaultBranch: 'main', repositoryId: '101', bindingRevision: 1, branches: [{ name: 'main', headSha: sha }], page: 1,
  } } }));
  await page.route(repositoryRoute + '/branches', route => {
    branchCreations++;
    return route.fulfill({ json: { data: { name: 'docs/history', headSha: sha, created: true } } });
  });
  await page.route(repositoryRoute + '/commits?*', route => {
    if (new URL(route.request().url()).searchParams.get('branch') === 'docs/history') {
      newBranchDiscoveries++;
      if (newBranchDiscoveries === 1) return route.fulfill({ status: 502, json: {
        error: { code: 'GITHUB_UNAVAILABLE', message: 'Commit discovery is temporarily unavailable.' },
      } });
      return route.fulfill({ json: { data: { scopeToken: 'new-scope', commits: [] } } });
    }
    return route.fulfill({ json: { data: { scopeToken: 'main-scope', commits: [
      { sha, subject: 'Original branch work', suggested: true },
    ] } } });
  });
  await page.goto('/sessions/new?projectId=' + projectId);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByLabel('Work summary').fill('Notes written before retrying the integration.');
  await page.getByText('GitHub context', { exact: true }).click();
  await page.getByRole('button', { name: 'Browse branches' }).click();
  await page.getByRole('combobox', { name: 'Branch', exact: true }).selectOption('main');
  await expect(page.getByRole('checkbox', { name: /Original branch work/ })).toBeChecked();
  await page.getByText('Create a branch', { exact: true }).click();
  await page.getByLabel('New branch name').fill('docs/history');
  await page.getByRole('button', { name: 'Create GitHub branch' }).click();
  await expect(page.getByText('Commit discovery is temporarily unavailable.')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /Original branch work/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry commit discovery' }).click();
  await expect(page.getByText('No commits were returned for this branch.')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Branch', exact: true })).toHaveValue('docs/history');
  await expect(page.getByLabel('Work summary')).toHaveValue('Notes written before retrying the integration.');
  expect(branchCreations).toBe(1);
  expect(newBranchDiscoveries).toBe(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});
