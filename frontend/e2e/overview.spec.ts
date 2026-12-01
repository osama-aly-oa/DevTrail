import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { todayInIstanbul } from '../src/shared/domain';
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
  await expect(projectNavigation.getByRole('link', { name: 'Project overview' })).toHaveAttribute('aria-current', 'page');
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
  await expect(day).toHaveAttribute('data-level', '4');
  const cell = (await day.boundingBox())!;
  expect(cell.width).toBeCloseTo(cell.height, 0);
  const latestDay = calendar.getByRole('link', { name: 'Jun 3, 1 session' });
  await expect(latestDay).toHaveAttribute('data-level', '2');
  await expect(calendar.locator('a[tabindex="0"]')).toHaveCount(1);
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

test('opens project progress evidence and historical records at 320 pixels', async ({ page, ownerHeaders: headers }) => {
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
  await navigation.getByText('Historical records', { exact: true }).click();
  await navigation.getByRole('link', { name: 'Insights', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Project insights' })).toBeVisible();
  await expect(navigation.locator('details')).not.toHaveAttribute('open', '');
  await expect(navigation.locator('summary')).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
