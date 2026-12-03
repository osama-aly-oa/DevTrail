import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { test } from './owner-fixture';

async function createStudioProject(page: Page, headers: Record<string, string>) {
  const response = await page.request.post('/api/v1/projects', { headers, data: { name: 'Studio ' + randomUUID() } });
  expect(response.status()).toBe(201);
  return (await response.json()).data.id as string;
}

test('shows a Work Summary error only on a failed finalization', async ({ page, ownerHeaders }) => {
  const projectId = await createStudioProject(page, ownerHeaders);
  await page.goto('/sessions/new?projectId=' + projectId);
  const title = page.getByLabel('Session title');
  const summary = page.getByLabel('Work summary');
  const requiredError = page.getByText('Work summary is required.', { exact: true });
  const oldHelp = page.getByText('Required for a final session.', { exact: false });
  await expect(summary).toBeVisible();
  await expect(requiredError).toHaveCount(0);
  await expect(oldHelp).toHaveCount(0);
  await expect(page.getByLabel('Work focus')).toHaveCount(0);
  const standardInput = page.getByLabel('Technologies');
  for (const property of ['font-size', 'font-weight', 'padding', 'height']) {
    await expect(title).toHaveCSS(property, await standardInput.evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property));
  }
  await title.fill('Validate session notes');
  const finalize = page.getByRole('button', { name: 'Finalize session' });
  await finalize.click();
  await expect(requiredError).toBeVisible();
  await expect(summary).toHaveAccessibleDescription('Work summary is required.');
  await summary.fill('   ');
  await finalize.click();
  await expect(requiredError).toBeVisible();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved.', { exact: true })).toBeVisible();
  await expect(requiredError).toHaveCount(0);
  const savedPath = new URL(page.url()).pathname;
  const saved = await page.request.get('/api/v1' + savedPath);
  expect((await saved.json()).data).toMatchObject({ status: 'draft', workSummary: '' });

  await page.goto(savedPath + '/edit');
  await expect(page.getByLabel('Work focus')).toHaveCount(0);
  await expect(summary).toHaveValue('');
  await expect(requiredError).toHaveCount(0);
  await expect(oldHelp).toHaveCount(0);
  await expect(title).toHaveCSS('height', await standardInput.evaluate(element => getComputedStyle(element).height));
  await finalize.click();
  await expect(requiredError).toBeVisible();
  await summary.fill('Reviewed **parser fixtures**.');
  await expect(requiredError).toHaveCount(0);
  await expect(summary).not.toHaveAttribute('aria-invalid', 'true');
  await finalize.click();
  await expect(page.getByRole('heading', { name: 'Validate session notes', exact: true })).toBeVisible();
  await expect(page.getByText('Work focus', { exact: true })).toHaveCount(0);
  await expect(page.locator('strong').filter({ hasText: /^parser fixtures$/ })).toBeVisible();
});

test('previews an individual AI field and keeps manual text until explicit acceptance', async ({ page, ownerHeaders }) => {
  const projectId = await createStudioProject(page, ownerHeaders);
  await page.route('**/api/v1/integrations/status', route => route.fulfill({ json: {
    data: { github: { authenticated: false, branchWritesConfigured: false }, ai: { configured: true } },
  } }));
  await page.route('**/api/v1/ai/session-proposals', async route => {
    const input = route.request().postDataJSON();
    expect(input).toMatchObject({ notes: 'Traced the date boundary.' });
    expect(input.githubSelection).toBeUndefined();
    const title = { text: 'Date boundary proposal', evidenceIds: ['note-1'], basis: 'observed' };
    const proposals = input.field === 'title' ? { title } : { title, technicalDecisions: { ...title, text: 'Kept date-only input.' } };
    return route.fulfill({ json: { data: {
      receipt: 'browser-fixture', contextWarnings: ['Some diff content exceeded the local context limit.'], proposals,
    } } });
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
  await expect(page.getByText('Date boundary proposal', { exact: true })).toBeVisible({ timeout: 22_000 });
  const preview = page.getByRole('region', { name: 'Proposal preview' });
  await expect(preview.getByText('My manual title', { exact: true })).toBeVisible();
  await expect(preview.getByText('Sources · Your notes', { exact: true })).toBeVisible();
  await expect(preview.getByText('Some diff content exceeded the local context limit.')).toBeVisible();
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

test('regenerates each Mock AI field after Apply All and saves the combined approvals', async ({ page, ownerHeaders }) => {
  const projectId = await createStudioProject(page, ownerHeaders);
  await page.goto('/sessions/new?projectId=' + projectId);
  const fields = {
    title: 'title', workSummary: 'work summary', learningNotes: 'learning notes', challenges: 'challenges',
    technologies: 'technologies', tags: 'tags', categories: 'activity categories',
  } as const;
  const values = () => page.getByRole('form', { name: 'Session Studio' }).evaluate((form, fields) =>
    Object.fromEntries([...Object.keys(fields), 'technicalDecisions', 'references', 'durationMinutes'].map(name => [name,
      name === 'categories' ? [...form.querySelectorAll('.v2-option-chips input:checked')].map(input => input.nextElementSibling?.textContent)
        : form.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`)?.value,
    ])), fields);
  await page.getByLabel('Technologies').fill('Manual compiler runtime');
  await page.locator('input[name="tags"]').fill('manual-tag');
  await page.getByRole('checkbox', { name: 'Code Review', exact: true }).check();
  await page.getByLabel('Reference links').fill('https://example.com/manual-work');
  await page.getByLabel('Duration in minutes').fill('27');
  await page.getByText('AI-assisted documentation', { exact: true }).click();
  const notes = page.getByLabel('Notes for AI');
  const preview = page.getByRole('region', { name: 'Proposal preview' });
  const selectField = page.getByLabel('Generate for');
  const generateAll = page.getByRole('button', { name: 'Generate proposals', exact: true });

  await notes.fill('Learning: Preserve parser byte offsets\nChallenge: Diagnose ambiguous tokens');
  await generateAll.click();
  await expect(preview.getByRole('button', { name: 'Use work summary', exact: true })).toBeVisible();
  await expect(preview.locator('.studio-proposed-text').filter({ hasText: 'Recorded learning' })).toContainText('Preserve parser byte offsets');
  await expect(page.getByLabel('Work summary')).toHaveValue('');

  await notes.fill([
    'Implemented and fixed a React API parser. Added TypeScript and PostgreSQL authentication endpoints with Playwright tests.',
    'Refactored the Python schema validation and documented accessibility and performance.',
    'Reviewed Docker deployment on GitHub Actions.',
    'Learning: Preserve byte offsets in Rust',
    'Challenge: Diagnose ambiguous tokens',
  ].join('\n'));
  await generateAll.click();
  for (const label of Object.values(fields)) {
    await expect(preview.getByRole('button', { name: 'Use ' + label, exact: true })).toBeVisible();
  }
  await selectField.selectOption('title');
  await page.getByRole('button', { name: 'Regenerate title', exact: true }).click();
  await expect(preview.locator('.studio-proposal').filter({ has: page.getByRole('button', { name: 'Use title', exact: true }) })
    .locator('.studio-proposed-text')).toContainText('Studio ');
  await expect(preview.getByRole('button', { name: 'Use work summary', exact: true })).toBeVisible();
  await preview.getByRole('button', { name: 'Use all proposals' }).click();
  await page.getByLabel('Technical decisions').fill('Manual decision after Apply All.');

  for (const [field, label] of Object.entries(fields)) {
    await selectField.selectOption(field);
    const regenerate = page.getByRole('button', { name: 'Regenerate ' + label, exact: true });
    let priorSuggestion = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      const before = await values();
      await expect(regenerate).toBeEnabled();
      await regenerate.click();
      await expect(preview.locator('.studio-proposal')).toHaveCount(1);
      const suggestion = await preview.locator('.studio-proposed-text').innerText();
      expect(suggestion).not.toBe(priorSuggestion);
      priorSuggestion = suggestion;
      expect(await values()).toEqual(before);
      await preview.getByRole('button', { name: 'Use ' + label, exact: true }).click();
      const after = await values();
      expect(after[field]).not.toEqual(before[field]);
      expect({ ...after, [field]: before[field] }).toEqual(before);
    }
  }
  await page.locator('input[name="tags"]').fill((await page.locator('input[name="tags"]').inputValue()) + ', manual-after');
  const accepted = await values();
  expect(accepted.technologies).toContain('Manual compiler runtime');
  expect(accepted.tags).toContain('manual-tag');
  expect(accepted.categories).toContain('Code Review');
  expect(accepted.references).toBe('https://example.com/manual-work');
  expect(accepted.technicalDecisions).toBe('Manual decision after Apply All.');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved.', { exact: true })).toBeVisible();
  const savedPath = new URL(page.url()).pathname;
  await page.goto(savedPath + '/edit');
  await expect(page.getByLabel('Work summary')).toHaveValue(String(accepted.workSummary));
  expect(await values()).toEqual(accepted);
  await page.getByRole('button', { name: 'Finalize session' }).click();
  await expect(page.getByRole('heading', { name: String(accepted.title), exact: true })).toBeVisible();
});

test('generates and reopens reviewed Mock AI documentation with the real backend', async ({ page, ownerHeaders }) => {
  const projectId = await createStudioProject(page, ownerHeaders);
  await page.goto('/sessions/new?projectId=' + projectId);
  const metadata = page.locator('details.studio-metadata');
  await expect(metadata).toHaveJSProperty('open', true);
  await page.getByText('Tags, categories and references', { exact: true }).click();
  await expect(metadata).toHaveJSProperty('open', false);
  await page.getByText('Tags, categories and references', { exact: true }).click();
  await page.getByLabel('Technologies').fill('PostgreSQL');
  await page.getByLabel('Tags', { exact: false }).fill('parser');
  await page.getByRole('checkbox', { name: 'Testing', exact: true }).check();
  await page.getByLabel('Reference links').fill('https://example.com/parser-notes');
  await page.getByLabel('Duration in minutes').fill('27');
  await page.getByText('AI-assisted documentation', { exact: true }).click();
  await expect(page.getByText(/Review these simulated suggestions/)).toBeVisible();
  await page.getByLabel('Notes for AI').fill('Added escaped-token coverage in TypeScript.\nLearning: Preserve byte offsets\nChallenge: Ambiguous tokens');
  await expect(page.getByRole('option', { name: 'work focus' })).toHaveCount(0);
  await expect(page.getByRole('option', { name: 'reference links' })).toHaveCount(0);
  await page.getByLabel('Generate for').selectOption('technologies');
  await page.getByRole('button', { name: 'Regenerate technologies' }).click();
  const preview = page.getByRole('region', { name: 'Proposal preview' });
  await expect(preview.getByText('Inference', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Technologies')).toHaveValue('PostgreSQL');
  await preview.getByRole('button', { name: 'Use technologies' }).click();
  await expect(page.getByLabel('Technologies')).toHaveValue('PostgreSQL, TypeScript');
  await page.getByRole('button', { name: 'Undo applied proposals' }).click();
  await expect(page.getByLabel('Technologies')).toHaveValue('PostgreSQL');
  await page.getByLabel('Generate for').selectOption('');
  await page.getByRole('button', { name: 'Generate proposals', exact: true }).click();
  await expect(preview.getByText('Preserve byte offsets', { exact: true })).toBeVisible();
  await expect(preview.getByText('Simulated · Review before applying')).toHaveCount(2);
  await expect(preview.getByText('Ambiguous tokens', { exact: true })).toBeVisible();
  for (const label of ['title', 'work summary', 'learning notes', 'challenges', 'technologies', 'tags', 'activity categories']) {
    await expect(preview.getByRole('button', { name: 'Use ' + label, exact: true })).toBeVisible();
  }
  await expect(preview.getByText('Work focus', { exact: true })).toHaveCount(0);
  await expect(preview.getByText('Reference links', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Session title')).toHaveValue('');
  await expect(page.getByRole('checkbox', { name: 'Feature Development', exact: true })).not.toBeChecked();
  await preview.getByRole('button', { name: 'Use all proposals' }).click();
  await expect(page.getByLabel('Session title')).toHaveValue(/Added escaped-token coverage in TypeScript/);
  await expect(page.getByLabel('Work summary')).toHaveValue(/Added escaped-token coverage in TypeScript/);
  await expect(page.getByLabel('Technologies')).toHaveValue('PostgreSQL, TypeScript');
  await expect(page.locator('input[name="tags"]')).toHaveValue('parser, testing');
  await expect(page.getByRole('checkbox', { name: 'Feature Development', exact: true })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Testing', exact: true })).toBeChecked();
  await expect(page.getByLabel('Reference links')).toHaveValue('https://example.com/parser-notes');
  await page.locator('input[name="tags"]').fill('parser, testing, regression');
  await page.getByLabel('Learning notes').fill('Practiced byte offset assertions.');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved.', { exact: true })).toBeVisible();
  const savedPath = new URL(page.url()).pathname;
  const saved = await page.request.get('/api/v1' + savedPath);
  const record = (await saved.json()).data;
  expect(record).not.toHaveProperty('workFocus');
  expect(record).toMatchObject({ title: expect.stringContaining('Added escaped-token coverage'),
    workSummary: expect.stringContaining('Added escaped-token coverage'), status: 'draft', durationMinutes: 27,
    technologies: ['PostgreSQL', 'TypeScript'], tags: ['parser', 'testing', 'regression'],
    categories: expect.arrayContaining(['Testing', 'Feature Development']), references: ['https://example.com/parser-notes'],
    learningNotes: 'Practiced byte offset assertions.', challenges: 'Ambiguous tokens',
    generatedFields: { learningNotes: { edited: true }, technologies: { edited: true }, tags: { edited: true }, categories: { edited: true } } });
  await page.goto(savedPath + '/edit');
  await expect(metadata).toHaveJSProperty('open', true);
  await expect(page.getByLabel('Technologies')).toHaveValue('PostgreSQL, TypeScript');
  await expect(page.locator('input[name="tags"]')).toHaveValue('parser, testing, regression');
  await expect(page.getByRole('checkbox', { name: 'Testing', exact: true })).toBeChecked();
  await expect(page.getByLabel('Reference links')).toHaveValue('https://example.com/parser-notes');
  await expect(page.getByLabel('Learning notes')).toHaveValue('Practiced byte offset assertions.');
  await page.getByRole('button', { name: 'Finalize session' }).click();
  await expect(page.getByRole('heading', { name: record.title, exact: true })).toBeVisible();
  await expect(page.getByText('Practiced byte offset assertions.', { exact: true })).toBeVisible();
  const reopened = await page.request.get('/api/v1' + savedPath);
  expect((await reopened.json()).data).toMatchObject({ status: 'final', durationMinutes: 27 });
});

test('retries Studio availability and cancels a pending proposal without losing input', async ({ page, ownerHeaders }) => {
  const projectId = await createStudioProject(page, ownerHeaders);
  let statusRequests = 0;
  await page.route('**/api/v1/integrations/status', route => ++statusRequests === 1
    ? route.fulfill({ status: 503, json: { error: { message: 'Fixture availability failure' } } }) : route.continue());
  let slowRequest = true;
  await page.route('**/api/v1/ai/session-proposals', async route => {
    if (slowRequest) {
      slowRequest = false;
      await setTimeout(800);
    }
    await route.continue().catch(() => { /* The cancelled browser request may already be closed. */ });
  });
  await page.goto('/sessions/new?projectId=' + projectId);
  await page.getByText('AI-assisted documentation', { exact: true }).click();
  await page.getByRole('button', { name: 'Check again' }).click();
  const notes = page.getByLabel('Notes for AI');
  await notes.fill('Investigated a parser fixture.');
  await page.getByRole('button', { name: 'Generate proposals', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel generation' }).click();
  await expect(notes).toHaveValue('Investigated a parser fixture.');
  await expect(page.getByRole('region', { name: 'Proposal preview' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Generate proposals', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Proposal preview' })).toBeVisible();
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
