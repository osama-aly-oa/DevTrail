import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { displayDate, todayInIstanbul } from '../src/shared/domain';
import { test } from './owner-fixture';

test('reads the existing Overview layout and follows project-scoped finalized activity', async ({ page, ownerHeaders: headers }) => {
  const project = await page.request.post('/api/v1/projects', { headers, data: { name: 'Overview ' + randomUUID(), status: 'completed' } });
  expect(project.status()).toBe(201);
  const projectId = (await project.json()).data.id as string;
  for (const session of [
    { title: 'Measured half hour', sessionDate: '2025-06-02', durationMinutes: 30, status: 'final' },
    { title: 'Measured hour', sessionDate: '2025-06-02', durationMinutes: 60, status: 'final' },
    { title: 'Untimed final', sessionDate: '2025-06-03', durationMinutes: null, status: 'final' },
    { title: 'Excluded draft', sessionDate: '2025-06-02', durationMinutes: 120, status: 'draft' },
  ]) {
    const response = await page.request.post('/api/v1/sessions', { headers, data: { ...session, projectId, workSummary: 'Fixture notes.' } });
    expect(response.status()).toBe(201);
  }

  await page.goto('/projects/' + projectId);
  const projectNavigation = page.getByRole('navigation', { name: 'Project workspace' });
  await expect(projectNavigation.getByRole('link', { name: 'Project Overview' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'Recorded progress' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Session history' })).toBeVisible();
  await page.getByRole('link', { name: 'Analytics', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Time by technology' })).toBeVisible();
  await page.getByLabel('Activity period').selectOption('7');
  await expect(page).toHaveURL(/tab=analytics&period=7$/);
  await page.getByRole('link', { name: 'View project activity' }).click();
  await expect(page).toHaveURL(/\/overview\?projectId=\d+&period=7$/);
  await expect(page.getByRole('button', { name: 'Week', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Project', { exact: true })).toHaveValue(projectId);
  const filterToggle = page.locator('details.filter-popover > summary');
  await filterToggle.click();
  await page.getByLabel('From date').fill('2025-06-01');
  await page.getByLabel('To date').fill('2025-06-05');
  const started = performance.now();
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(filterToggle).toBeFocused();
  await expect(page).toHaveURL(/projectId=\d+&from=2025-06-01&to=2025-06-05$/);
  const summary = page.locator('.overview-stats');
  await expect(summary.locator('.overview-stat > strong')).toHaveText(['1h 30m', '3', '0 days', '2 days', '2', '1']);
  await expect(page.locator('.metric-wide .trend-chart')).toBeVisible();
  console.log('Overview fixture filter to visible measures and activity: ' + Math.round(performance.now() - started) + ' ms');

  await page.reload();
  await expect(page.getByLabel('Project', { exact: true })).toHaveValue(projectId);
  await expect(summary.locator('.overview-stat > strong')).toHaveText(['1h 30m', '3', '0 days', '2 days', '2', '1']);
  await page.getByLabel('Project', { exact: true }).selectOption('');
  await expect(page).toHaveURL(/\/overview\?from=2025-06-01&to=2025-06-05$/);
  await page.goBack();
  await expect(page.getByLabel('Project', { exact: true })).toHaveValue(projectId);
  const projectDistribution = page.locator('.overview-project-ranking').getByRole('link', { name: /3 sessions/ });
  await expect(projectDistribution).toHaveAttribute('href', '/sessions?' + new URLSearchParams({
    from: '2025-06-01', to: '2025-06-05', projectId, status: 'final',
  }));
  await page.getByRole('button', { name: 'Time', exact: true }).click();
  await expect(page.getByText('Daily development time', { exact: true })).toBeVisible();
  const calendar = page.getByLabel('Contribution calendar', { exact: true });
  const day = calendar.getByRole('link', { name: 'Jun 2, 2 sessions' });
  await expect(day).toHaveAttribute('data-level', '2');
  const cell = (await day.boundingBox())!;
  expect(cell.width).toBeCloseTo(cell.height, 0);
  const latestDay = calendar.getByRole('link', { name: 'Jun 3, 1 session' });
  await expect(latestDay).toHaveAttribute('data-level', '1');
  await expect(calendar.locator('a[tabindex="0"]')).toHaveCount(1);
  await expect(page.getByText('Use the arrow keys to move between days.', { exact: true })).toBeHidden();
  await expect(calendar).toHaveAccessibleDescription('Use the arrow keys to move between days.');
  if (process.env.E2E_CAPTURE) await page.screenshot({ path: 'test-results/overview-release-scoped-desktop.png', fullPage: true });
  await latestDay.focus();
  await page.keyboard.press('ArrowUp');
  await expect(day).toBeFocused();
  await expect(day).toHaveAttribute('tabindex', '0');
  await expect(page.locator('.calendar-day-preview')).toContainText('2 sessions');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp('/sessions\\?.*from=2025-06-02.*projectId=' + projectId + '.*status=final'));
  const source = page.getByRole('link', { name: 'View session: Measured half hour', exact: true });
  await expect(source).toBeVisible();
  await expect(page.getByText('Excluded draft', { exact: true })).toHaveCount(0);
  await source.click();
  await expect(page.getByRole('heading', { name: 'Measured half hour', exact: true })).toBeVisible();

  await page.goto('/projects/' + projectId);
  await page.getByRole('link', { name: 'View Journey', exact: true }).click();
  await expect(page.getByLabel('Project', { exact: true })).toHaveValue(projectId);
  await expect(page.locator('.journey-station')).toHaveCount(2);
});

test('opens project progress evidence and shows all workspace tabs at 320 pixels', async ({ page, ownerHeaders: headers }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const project = await page.request.post('/api/v1/projects', { headers, data: { name: 'Recent progress ' + randomUUID() } });
  expect(project.status()).toBe(201);
  const projectId = (await project.json()).data.id as string;
  const date = todayInIstanbul();
  const title = 'Trace cache invalidation';

  for (const session of [{ title, status: 'final', durationMinutes: 42 }, { title: 'Unfinished follow-up', status: 'draft', durationMinutes: 60 }]) {
    const response = await page.request.post('/api/v1/sessions', { headers, data: {
      ...session, projectId, sessionDate: date, workSummary: 'Fixture notes for the progress chart.',
    } });
    expect(response.status()).toBe(201);
  }

  const projectPath = '/projects/' + projectId;
  await page.goto(projectPath);
  const progress = page.getByRole('region', { name: 'Recorded progress' });
  await expect(progress.locator('.project-metrics strong')).toHaveText(['42m', '1', '1']);
  await expect(progress.getByRole('link', { name: /Latest session.*Trace cache invalidation/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Session history' }).getByText('Unfinished follow-up')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await progress.getByRole('link', { name: /, 1 session$/ }).click();
  await expect(page).toHaveURL(new RegExp('/sessions\\?.*to=' + date + '.*projectId=' + projectId + '.*status=final'));
  await expect(page.getByRole('link', { name: 'View session: ' + title })).toBeVisible();
  await expect(page.getByText('Unfinished follow-up')).toHaveCount(0);

  await page.goto(projectPath);
  const navigation = page.getByRole('navigation', { name: 'Project workspace' });
  await expect(navigation.getByRole('link')).toHaveText(['Project Overview', 'Analytics', 'GitHub', 'Learning Outcomes', 'Challenges']);
  await expect(navigation.locator('details')).toHaveCount(0);
  await navigation.getByRole('link', { name: 'Analytics' }).click();
  await expect(page.getByRole('heading', { name: 'Time by technology' })).toBeVisible();
  await navigation.getByRole('link', { name: 'GitHub' }).click();
  await expect(page.getByRole('heading', { name: 'Connect a GitHub repository' })).toBeVisible();
  const learning = navigation.getByRole('link', { name: 'Learning Outcomes' });
  await learning.click();
  await expect(learning).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'Technology exposure' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.goBack();
  await expect(navigation.getByRole('link', { name: 'GitHub' })).toHaveAttribute('aria-current', 'page');
  await page.goForward();
  await expect(learning).toHaveAttribute('aria-current', 'page');
});

test('lists project challenges from finalized sessions and refreshes after visiting the source', async ({ page, ownerHeaders: headers }) => {
  async function createProject(name: string) {
    const response = await page.request.post('/api/v1/projects', { headers, data: { name: name + ' ' + randomUUID() } });
    expect(response.status()).toBe(201);
    return (await response.json()).data.id as string;
  }

  const projectId = await createProject('Project challenges');
  const otherProjectId = await createProject('Other challenges');
  const newestDate = '2025-07-05';
  const olderDate = '2025-07-01';
  const challenge = 'The query scanned every row.\nThe index was partial.\nThe filter used a different predicate.\nThe execution plan confirmed the mismatch.';
  let newestId = '';
  let revision = 0;
  for (const session of [
    { title: 'Newest challenge', sessionDate: newestDate, challenges: challenge },
    { title: 'Older challenge', sessionDate: olderDate, challenges: 'The cache held stale keys.' },
    { title: 'Blank challenge', sessionDate: '2025-07-06', challenges: '   ' },
    { title: 'Missing challenge', sessionDate: '2025-07-07' },
    { title: 'Draft challenge', sessionDate: '2025-07-08', status: 'draft', challenges: 'Still being investigated.' },
    { title: 'Other project challenge', sessionDate: '2025-07-09', projectId: otherProjectId, challenges: 'Outside this project.' },
  ]) {
    const response = await page.request.post('/api/v1/sessions', { headers, data: {
      projectId, status: 'final', workSummary: 'Recorded a debugging session.', ...session,
    } });
    expect(response.status()).toBe(201);
    if (session.title === 'Newest challenge') {
      const { data } = await response.json();
      newestId = data.id;
      revision = data.revision;
    }
  }

  await page.route('**/api/v1/sessions?*', route => {
    const url = new URL(route.request().url());
    url.searchParams.set('limit', '2');
    return route.continue({ url: url.toString() });
  });

  const projectPath = '/projects/' + projectId;
  await page.goto(projectPath);
  const tab = page.getByRole('navigation', { name: 'Project workspace' }).getByRole('link', { name: 'Challenges', exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-current', 'page');
  await expect(page).toHaveURL(new RegExp(projectPath + '\\?tab=challenges$'));

  const panel = page.getByRole('region', { name: 'Technical challenges' });
  const rows = panel.getByRole('listitem');
  await expect(rows.getByRole('link')).toHaveText(['Newest challenge', 'Older challenge']);
  await expect(rows.nth(0)).toContainText(displayDate(newestDate));
  await expect(rows.nth(1)).toContainText(displayDate(olderDate));
  const note = rows.nth(0).getByText(challenge, { exact: true });
  await expect(note).toBeVisible();
  expect(await note.evaluate(node => node.scrollHeight <= node.clientHeight)).toBe(true);
  await expect(rows.nth(1)).toContainText('The cache held stale keys.');

  await rows.getByRole('link', { name: 'Newest challenge' }).click();
  await expect(page).toHaveURL(new RegExp('/sessions/' + newestId + '$'));
  await expect(page.getByRole('heading', { name: 'Newest challenge' })).toBeVisible();
  const updated = 'The query now uses the expected index.';
  const response = await page.request.patch('/api/v1/sessions/' + newestId, { headers, data: {
    challenges: updated, expectedRevision: revision,
  } });
  expect(response.status()).toBe(200);
  await page.goBack();
  await expect(panel.getByText(updated)).toBeVisible();
  await expect(panel.getByText(challenge, { exact: true })).toHaveCount(0);

  await page.goto(projectPath + '?tab=challenges');
  await expect(panel.getByText(updated)).toBeVisible();
  await page.setViewportSize({ width: 320, height: 690 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.goto('/projects/' + await createProject('Empty challenges') + '?tab=challenges');
  await expect(panel.getByText('Record a challenge in a finalized session to build this history.')).toBeVisible();
  await expect(rows).toHaveCount(0);
});

test('preserves learning evidence and falls back to Project Overview for retired tab URLs', async ({ page, ownerHeaders: headers }) => {
  const project = await page.request.post('/api/v1/projects', { headers, data: { name: 'Learning outcomes ' + randomUUID() } });
  expect(project.status()).toBe(201);
  const projectId = (await project.json()).data.id as string;
  const session = await page.request.post('/api/v1/sessions', { headers, data: {
    projectId, sessionDate: todayInIstanbul(), status: 'final', title: 'Practice typed queries',
    workSummary: 'Recorded query examples.', learningNotes: 'Narrow query results early.', technologies: ['TypeScript'], durationMinutes: 42,
  } });
  expect(session.status()).toBe(201);
  const sessionId = (await session.json()).data.id as string;

  const projectPath = '/projects/' + projectId;
  const navigation = page.getByRole('navigation', { name: 'Project workspace' });
  for (const tab of ['insights', 'milestones', 'roadmap', 'learning-goals']) {
    await page.goto(projectPath + '?tab=' + tab);
    await expect(navigation.locator('[aria-current="page"]')).toHaveText('Project Overview');
    await expect(page.getByRole('heading', { name: 'Recorded progress' })).toBeVisible();
  }

  await page.goto(projectPath + '?tab=learning');
  await expect(navigation.locator('[aria-current="page"]')).toHaveText('Learning Outcomes');
  await expect(page.getByRole('heading', { name: 'Technology exposure' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Related sessions' })).toBeVisible();
  await expect(page.getByText('Narrow query results early.')).toBeVisible();
  const technology = page.getByRole('button', { name: 'TypeScript 1' });
  await technology.click();
  await expect(technology).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.v2-practice .v2-metric-strip strong')).toHaveText(['1', '42m', '1']);
  await expect(page.getByRole('heading', { name: /Learning goals|Learning trend|Practice trend/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'New learning goal' })).toHaveCount(0);
  const related = page.getByRole('link', { name: 'Practice typed queries', exact: true });
  await expect(related).toHaveAttribute('href', '/sessions/' + sessionId);
  await related.click();
  await expect(page.getByRole('heading', { name: 'Practice typed queries' })).toBeVisible();

  const goal = await page.request.post('/api/v1/learning-goals', { headers, data: {
    projectId, title: 'Historical TypeScript goal', technology: 'TypeScript',
  } });
  expect(goal.status()).toBe(201);
  const goalId = (await goal.json()).data.id as string;
  await page.goto('/learning?projectId=' + projectId + '&record=' + goalId);
  await expect(page.getByRole('heading', { name: 'Technology exposure' })).toBeVisible();
  await expect(page.getByText('Historical TypeScript goal')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'New learning goal' })).toHaveCount(0);
});
