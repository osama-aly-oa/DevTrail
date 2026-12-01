import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('reads the existing Overview layout and follows project-scoped finalized activity', async ({ page, baseURL }) => {
  const origin = baseURL ?? '';
  const auth = await page.request.post('/api/v1/auth/login', { headers: { Origin: origin }, data: {
    username: process.env.E2E_OWNER_USERNAME, password: process.env.E2E_OWNER_PASSWORD,
  } });
  expect(auth.ok()).toBe(true);
  const headers = { Origin: origin, 'X-CSRF-Token': (await auth.json()).data.csrfToken as string };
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
  await expect(page.getByRole('navigation', { name: 'Project workspace' })).toBeVisible();
  await page.getByRole('link', { name: 'Analytics', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Time by technology' })).toBeVisible();
  await page.getByRole('link', { name: 'View project activity' }).click();
  await expect(page).toHaveURL(/\/overview\?projectId=\d+$/);
  const filterToggle = page.locator('details.filter-popover > summary');
  await filterToggle.click();
  await expect(page.getByLabel('Project', { exact: true })).toHaveValue(projectId);
  await page.getByLabel('From date').fill('2025-06-01');
  await page.getByLabel('To date').fill('2025-06-05');
  const started = performance.now();
  await page.getByRole('button', { name: 'Apply filters' }).click();
  const summary = page.locator('.overview-stats');
  await expect(summary.locator('.overview-stat > strong')).toHaveText(['1h 30m', '3', '0 days', '2 days', '2', '1']);
  await expect(page.locator('.metric-wide .trend-chart')).toBeVisible();
  console.log('Overview fixture filter to visible measures and activity: ' + Math.round(performance.now() - started) + ' ms');

  await page.getByRole('button', { name: 'Time', exact: true }).click();
  await expect(page.getByText('Daily development time', { exact: true })).toBeVisible();
  const calendar = page.getByLabel('Contribution calendar', { exact: true });
  const day = calendar.getByRole('link', { name: 'Jun 2, 2 sessions' });
  await expect(day).toHaveAttribute('data-level', '4');
  const cell = (await day.boundingBox())!;
  expect(cell.width).toBeCloseTo(cell.height, 0);
  await expect(calendar.getByRole('link', { name: 'Jun 3, 1 session' })).toHaveAttribute('data-level', '2');
  await filterToggle.click();
  if (process.env.E2E_CAPTURE) await page.screenshot({ path: 'test-results/overview-release-scoped-desktop.png', fullPage: true });
  await day.focus();
  await expect(day).toBeFocused();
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
