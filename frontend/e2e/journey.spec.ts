import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import type { Evolution } from '../src/features/journey/api';

test('navigates 36 finalized Journey stations and opens original records', async ({ page, baseURL }) => {
  const origin = baseURL ?? '';
  const auth = await page.request.post('/api/v1/auth/login', {
    headers: { Origin: origin }, data: { username: process.env.E2E_OWNER_USERNAME, password: process.env.E2E_OWNER_PASSWORD },
  });
  expect(auth.ok()).toBe(true);
  const headers = { Origin: origin, 'X-CSRF-Token': (await auth.json()).data.csrfToken as string };
  const response = await page.request.post('/api/v1/projects', { headers, data: { name: 'Journey ' + randomUUID() } });
  expect(response.status()).toBe(201);
  const projectId = (await response.json()).data.id as string;
  async function addSession(index: number) {
    const sessionDate = new Date(Date.UTC(2025, 0, index + 1)).toISOString().slice(0, 10);
    const session = await page.request.post('/api/v1/sessions', { headers, data: {
      projectId, sessionDate, status: 'final', title: 'Journey session ' + (index + 1), workSummary: 'Recorded test activity.',
    } });
    expect(session.status()).toBe(201);
  }
  for (let index = 0; index < 36; index++) await addSession(index);
  await page.goto('/journey?projectId=' + projectId);
  await expect(page.getByRole('heading', { name: 'Development Journey' })).toBeVisible();
  const stations = page.locator('.journey-station');
  await expect(stations).toHaveCount(36);
  if (process.env.E2E_CAPTURE) await page.screenshot({ path: 'test-results/journey-release-desktop.png', fullPage: true });
  const ranges = await stations.evaluateAll(nodes => nodes.map(node => {
    const { left, right } = node.getBoundingClientRect();
    return { left, right };
  }));
  expect(ranges.slice(1).every(({ left }, index) => left >= (ranges[index]?.right ?? Infinity))).toBe(true);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await stations.first().focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('complementary', { name: 'Station inspector' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Journey session 1', exact: true })).toHaveAttribute('href', /^\/sessions\/\d+$/);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Current position', exact: true }).click();
  await expect(page.locator('.react-flow__minimap')).toBeVisible();
  await page.getByRole('button', { name: 'Fit to view' }).click();
  await page.getByRole('button', { name: 'Focused view' }).click();
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 320, height: 800 });
  await page.getByRole('button', { name: 'Weekly', exact: true }).click();
  await expect(stations.first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole('button', { name: 'Project Evolution', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Generate Evolution' })).toBeDisabled();
  await page.getByRole('link', { name: 'View chronological Journey' }).click();
  await expect(stations).toHaveCount(36);
  for (let index = 36; index < 42; index++) await addSession(index);
  await page.evaluate(() => localStorage.setItem('devtrail.theme', 'dark'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(stations).toHaveCount(40);
  await page.getByRole('button', { name: 'Load earlier stations' }).click();
  await expect(stations).toHaveCount(42);
  if (process.env.E2E_CAPTURE) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: 'test-results/journey-release-dark-mobile.png', fullPage: true });
  }
});

test('reopens saved Evolution and retains its sources through a failed refresh', async ({ page, baseURL }) => {
  const origin = baseURL ?? '';
  const auth = await page.request.post('/api/v1/auth/login', { headers: { Origin: origin }, data: {
    username: process.env.E2E_OWNER_USERNAME, password: process.env.E2E_OWNER_PASSWORD,
  } });
  expect(auth.ok()).toBe(true);
  const headers = { Origin: origin, 'X-CSRF-Token': (await auth.json()).data.csrfToken as string };
  const project = await page.request.post('/api/v1/projects', { headers, data: { name: 'Evolution ' + randomUUID() } });
  expect(project.status()).toBe(201);
  const projectId = (await project.json()).data.id as string;
  const source = await page.request.post('/api/v1/sessions', { headers, data: {
    projectId, sessionDate: '2025-01-04', title: 'Original Evolution source', workSummary: 'Recorded setup.', status: 'final',
  } });
  expect(source.status()).toBe(201);
  const sourceId = (await source.json()).data.id as string;
  const unavailableId = '9223372036854775807';
  let result: Evolution = { status: 'outdated', revision: 1, generatedAt: '2025-01-05T08:00:00Z',
    eligibility: { eligible: true, reason: null }, stages: [{ id: 'stage-1', title: 'Recorded setup', summary: 'Fixture stage summary.',
      startDate: '2025-01-04', endDate: '2025-01-04', recordedMinutes: null, accomplishments: [], concepts: [],
      sources: [{ sessionId: sourceId, state: 'available' }, { sessionId: unavailableId, state: 'unavailable' }] }] };
  let requests = 0;
  const endpoint = '**/api/v1/projects/' + projectId + '/evolution';
  await page.route(endpoint, route => route.fulfill({ json: { data: result } }));
  await page.route(endpoint + '/generate', route => {
    expect(route.request().postDataJSON()).toMatchObject({ expectedRevision: 1 });
    requests++;
    if (requests === 1) return route.fulfill({ status: 502, json: { error: { code: 'AI_INVALID_RESPONSE', message: 'Fixture generation failed.' } } });
    result = { ...result, status: 'current', revision: 2, stages: result.stages.map(stage => ({ ...stage, title: 'Refreshed setup' })) };
    return route.fulfill({ json: { data: result } });
  });
  await page.goto('/journey?mode=evolution&projectId=' + projectId);
  await expect(page.getByText('This Evolution is outdated.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Refresh Evolution' })).toBeEnabled();
  expect(requests).toBe(0);
  await page.getByRole('button', { name: 'Refresh Evolution' }).click();
  await expect(page.getByRole('alert')).toContainText('Fixture generation failed.');
  const savedStation = page.getByRole('button', { name: /Recorded setup/ });
  await savedStation.focus();
  await page.keyboard.press('Enter');
  const inspector = page.getByRole('complementary', { name: 'Station inspector' });
  await expect(inspector.getByText('Session ' + unavailableId + ' · unavailable')).toBeVisible();
  await inspector.getByRole('link', { name: 'Session ' + sourceId, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Original Evolution source' })).toBeVisible();
  await page.goBack();
  await expect(savedStation).toBeVisible();
  expect(requests).toBe(1);
  await page.getByRole('button', { name: 'Refresh Evolution' }).click();
  await expect(page.getByRole('button', { name: /Refreshed setup/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: /Refreshed setup/ })).toBeVisible();
  expect(requests).toBe(2);
});
