import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import type { Evolution } from '../src/features/journey/api';
import { test } from './owner-fixture';

test('zooms around the cursor with the wheel in all Journey modes and scrolls the page outside the map', async ({ page, ownerHeaders: headers }) => {
  const project = await page.request.post('/api/v1/projects', { headers, data: { name: 'Journey wheel zoom ' + randomUUID() } });
  expect(project.status()).toBe(201);
  const projectId = (await project.json()).data.id as string;
  for (const sessionDate of ['2025-01-04', '2025-01-11', '2025-01-18']) {
    const session = await page.request.post('/api/v1/sessions', { headers, data: {
      projectId, sessionDate, title: 'Wheel zoom check', workSummary: 'Reviewed the Journey map.', status: 'final',
    } });
    expect(session.status()).toBe(201);
  }
  await page.setViewportSize({ width: 1280, height: 520 });
  await page.goto('/journey?projectId=' + projectId);
  const pane = page.locator('.react-flow__pane');
  const viewport = page.locator('.react-flow__viewport');
  const transform = () => viewport.evaluate(element => {
    const matrix = new DOMMatrixReadOnly(getComputedStyle(element).transform);
    return { x: matrix.e, y: matrix.f, zoom: matrix.a };
  });
  const pageScroll = () => page.evaluate(() => window.scrollY);
  const zoomLabel = page.getByTitle('Canvas zoom');

  for (const mode of ['Daily', 'Weekly', 'Project Evolution']) {
    await page.getByRole('button', { name: mode, exact: true }).click();
    if (mode === 'Project Evolution') {
      await page.getByRole('button', { name: 'Generate Evolution' }).click();
      await expect(page.getByRole('heading', { name: 'Saved project stages' })).toBeVisible();
    }
    await page.getByRole('button', { name: 'Current position', exact: true }).click();
    await expect(zoomLabel).toHaveText('100%');
    await page.evaluate(() => window.scrollTo(0, 0));
    const box = (await pane.boundingBox())!;
    const cursor = { x: Math.round(box.x + box.width * .72), y: Math.round(box.y + 120) };
    const anchor = ({ x, y, zoom }: Awaited<ReturnType<typeof transform>>) => ({
      x: (cursor.x - box.x - x) / zoom, y: (cursor.y - box.y - y) / zoom,
    });
    const before = anchor(await transform());
    await page.mouse.move(cursor.x, cursor.y);
    await page.mouse.wheel(0, -120);
    await expect.poll(async () => (await transform()).zoom).toBeGreaterThan(1);
    const zoomed = await transform();
    expect(anchor(zoomed).x).toBeCloseTo(before.x, 1);
    expect(anchor(zoomed).y).toBeCloseTo(before.y, 1);
    await page.mouse.wheel(0, 12);
    await expect.poll(async () => (await transform()).zoom).toBeLessThan(zoomed.zoom);
    await page.mouse.wheel(0, 10_000);
    await expect(zoomLabel).toHaveText('1%');
    await page.mouse.wheel(0, 120);
    await expect(zoomLabel).toHaveText('1%');
    expect(await pageScroll()).toBe(0);
    await page.mouse.wheel(0, -10_000);
    await expect(zoomLabel).toHaveText('160%');
    await page.mouse.wheel(0, -120);
    await expect(zoomLabel).toHaveText('160%');
    expect(await pageScroll()).toBe(0);

    const outside = { x: cursor.x, y: 10 };
    expect(await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('.react-flow')), outside)).toBe(false);
    await page.mouse.move(outside.x, outside.y);
    await page.mouse.wheel(0, 160);
    await expect.poll(pageScroll).toBeGreaterThan(0);
    await expect(zoomLabel).toHaveText('160%');
    await page.evaluate(() => window.scrollTo(0, 0));
  }
});

test('animates the route and current marker in each Journey mode and respects reduced motion', async ({ page, ownerHeaders: headers }) => {
  const project = await page.request.post('/api/v1/projects', { headers, data: { name: 'Animated Journey ' + randomUUID() } });
  expect(project.status()).toBe(201);
  const projectId = (await project.json()).data.id as string;
  for (const [index, sessionDate] of ['2025-01-04', '2025-01-11', '2025-01-18'].entries()) {
    const session = await page.request.post('/api/v1/sessions', { headers, data: {
      projectId, sessionDate, title: 'Journey route ' + index, workSummary: 'Verified marker placement.', status: 'final',
    } });
    expect(session.status()).toBe(201);
  }
  await page.goto('/journey?projectId=' + projectId);
  await page.evaluate(() => localStorage.setItem('devtrail.theme', 'light'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const line = page.locator('.road-centerline').first();
  const marker = page.locator('.journey-flow .current-marker');
  const markerEffect = () => marker.evaluate(element => getComputedStyle(element, '::after').animationName);
  for (const mode of ['Daily', 'Weekly', 'Project Evolution']) {
    await page.getByRole('button', { name: mode, exact: true }).click();
    if (mode === 'Project Evolution') {
      await page.getByRole('button', { name: 'Generate Evolution' }).click();
      await expect(page.getByRole('heading', { name: 'Saved project stages' })).toBeVisible();
    }
    await expect(line).toHaveCSS('animation-name', 'journey-route-flow');
    await expect(marker).toHaveCount(1);
    await expect.poll(markerEffect).toBe('journey-position-pulse');
    const earlierOffset = await line.evaluate(element => getComputedStyle(element).strokeDashoffset);
    await expect.poll(() => line.evaluate(element => getComputedStyle(element).strokeDashoffset)).not.toBe(earlierOffset);
    await expect.poll(() => marker.evaluate(element => Number(getComputedStyle(element, '::after').opacity))).toBeGreaterThan(0);
    expect(await page.locator('.station-marker:not(.current-marker)').evaluateAll(markers =>
      markers.every(element => getComputedStyle(element, '::after').animationName === 'none'))).toBe(true);

    const path = await line.getAttribute('d');
    const markerBefore = await marker.boundingBox();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(line).toHaveCSS('animation-name', 'none');
    await expect(line).toHaveCSS('stroke-dashoffset', '0px');
    await expect.poll(markerEffect).toBe('none');
    await expect(line).toHaveAttribute('d', path!);
    expect(await marker.boundingBox()).toEqual(markerBefore);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  }
  await page.evaluate(() => localStorage.setItem('devtrail.theme', 'dark'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(line).toHaveCSS('animation-name', 'journey-route-flow');
  await expect.poll(markerEffect).toBe('journey-position-pulse');
});

test('filters recorded evidence in Daily, Weekly and saved or fallback Evolution', async ({ page, ownerHeaders: headers }) => {
  const create = async (path: string, data: object) => {
    const response = await page.request.post('/api/v1/' + path, { headers, data });
    expect(response.status()).toBe(201);
    return (await response.json()).data.id as string;
  };
  const projectId = await create('projects', { name: 'Activity filters ' + randomUUID() });
  const other = await create('projects', { name: 'Other activity ' + randomUUID() });
  const add = (sessionDate: string, title: string, values = {}) => create('sessions', {
    projectId, sessionDate, title, workSummary: 'Recorded ' + title.toLowerCase(), status: 'final', ...values,
  });
  await add('2025-01-03', 'Layout basics');
  const mixed = await add('2025-01-07', 'Parse a sample', { learningNotes: 'Use a stable token offset.', challenges: 'Ambiguous tokens', durationMinutes: 25 });
  await add('2025-01-14', 'Trace older exception', { difficulties: 'Unclear exception origin' });
  await add('2025-01-15', 'Draft only', { learningNotes: 'Draft-only evidence', challenges: 'Draft-only challenge', status: 'draft' });
  await add('2025-01-16', 'Other project', { projectId: other, learningNotes: 'Other project evidence' });
  await page.goto('/journey?projectId=' + projectId);
  const activity = page.getByLabel('Activity type', { exact: true });
  const station = page.locator('.journey-station');
  const inspector = page.getByRole('complementary', { name: 'Station inspector' });
  async function openFirst() {
    await station.first().focus();
    await page.keyboard.press('Enter');
    await expect(inspector).toBeVisible();
  }
  await expect(activity).toHaveValue('all');
  for (const mode of ['Daily', 'Weekly']) {
    await page.getByRole('button', { name: mode, exact: true }).click();
    await expect(station).toHaveCount(3);
    await activity.selectOption('sessions');
    await openFirst();
    await expect(inspector.getByRole('link', { name: 'Recorded layout basics', exact: true })).toBeVisible();
    await inspector.getByRole('button', { name: 'Close inspector' }).click();
    await activity.selectOption('learning');
    await expect(station).toHaveCount(1);
    await openFirst();
    await expect(inspector.getByRole('link', { name: 'Use a stable token offset.' })).toHaveAttribute('href', '/sessions/' + mixed);
    await activity.selectOption('challenges');
    await expect(station).toHaveCount(2);
    await openFirst();
    await expect(inspector.getByRole('link', { name: 'Ambiguous tokens', exact: true })).toHaveAttribute('href', '/sessions/' + mixed);
    await activity.selectOption('all');
  }
  await activity.selectOption('learning');
  let generations = 0;
  page.on('request', request => { if (request.url().endsWith('/evolution/generate')) generations++; });
  await page.getByRole('button', { name: 'Project Evolution', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Chronological history' })).toBeVisible();
  await expect(station).toHaveCount(1);
  await page.getByRole('button', { name: 'Generate Evolution' }).click();
  await expect(page.getByRole('heading', { name: 'Saved project stages' })).toBeVisible();
  await expect(station).toHaveCount(1);
  await openFirst();
  await expect(inspector.getByRole('link', { name: 'Use a stable token offset.' })).toHaveAttribute('href', '/sessions/' + mixed);
  await activity.selectOption('challenges');
  await expect(station.first()).toBeVisible();
  await activity.selectOption('sessions');
  await expect(station).toHaveCount(2);
  await activity.selectOption('all');
  await expect(station).toHaveCount(2);
  expect(generations).toBe(1);
  await page.getByLabel('Project', { exact: true }).selectOption(other);
  await activity.selectOption('challenges');
  await expect(page.getByText('No challenges in this Journey')).toBeVisible();
  await expect(page.getByRole('link', { name: 'View chronological Journey' })).toHaveAttribute('href', /activity=challenges/);
});

test('generates and refreshes real Evolution stages and renders scoped developer insights', async ({ page, ownerHeaders: headers }) => {
  const makeProject = async (name: string) => {
    const response = await page.request.post('/api/v1/projects', { headers, data: { name: name + ' ' + randomUUID() } });
    expect(response.status()).toBe(201);
    return (await response.json()).data.id as string;
  };
  const compiler = await makeProject('Compiler review');
  const service = await makeProject('Service review');
  const empty = await makeProject('Empty review');
  const day = '2025-01-04';
  const add = async (projectId: string, sessionDate: string, challenge: string, durationMinutes: number | null, status = 'final') => {
    const response = await page.request.post('/api/v1/sessions', { headers, data: { projectId, sessionDate, status, durationMinutes,
      title: 'Work on ' + challenge, workSummary: 'Reviewed ' + challenge, learningNotes: 'Write a reproducible fixture.', challenges: challenge } });
    expect(response.status()).toBe(201);
    return (await response.json()).data.id as string;
  };
  const first = await add(compiler, '2025-01-02', 'Ambiguous tokens', 24);
  const second = await add(compiler, day, 'Ambiguous tokens', 15);
  const third = await add(compiler, day, 'Ambiguous tokens', null);
  await add(compiler, day, 'Draft only', 100, 'draft');
  await add(service, day, 'Pool saturation', 20);

  const path = '/journey?mode=evolution&projectId=' + compiler;
  await page.goto(path);
  const generatedResponse = page.waitForResponse(response => response.url().endsWith('/evolution/generate'));
  await page.getByRole('button', { name: 'Generate Evolution' }).click();
  const generated = (await (await generatedResponse).json()).data as Evolution;
  expect(generated.stages.map(stage => stage.recordedMinutes)).toEqual([24, 15]);
  expect(generated.stages.flatMap(stage => stage.sources.map(source => source.sessionId))).toEqual([first, second, third]);
  await expect(page.getByRole('heading', { name: 'Saved project stages' })).toBeVisible();
  await page.locator('.journey-station').last().click();
  const inspector = page.getByRole('complementary', { name: 'Station inspector' });
  await expect(inspector.getByText(/Recurring recorded challenge/)).toBeVisible();
  await inspector.locator('.journey-sources').locator('a[href="/sessions/' + second + '"]').click();
  await expect(page.getByRole('heading', { name: 'Work on Ambiguous tokens' })).toBeVisible();
  await page.goto(path);
  await expect(page.getByRole('button', { name: 'Refresh Evolution' })).toBeVisible();
  expect((await page.request.patch('/api/v1/sessions/' + first, { headers, data: { workSummary: 'Checked a new parser fixture.' } })).ok()).toBe(true);
  await page.reload();
  await expect(page.getByText(/This Evolution is outdated/)).toBeVisible();
  const refreshResponse = page.waitForResponse(response => response.url().endsWith('/evolution/generate'));
  await page.getByRole('button', { name: 'Refresh Evolution' }).click();
  const refreshed = (await (await refreshResponse).json()).data as Evolution;
  expect(refreshed).toMatchObject({ status: 'current', revision: 2 });
  expect(refreshed.stages.map(stage => stage.recordedMinutes)).toEqual([24, 15]);
  await page.getByLabel('Project', { exact: true }).selectOption(empty);
  await expect(page).toHaveURL('/journey?mode=evolution&projectId=' + empty);
  await expect(page.getByRole('button', { name: 'Generate Evolution' })).toBeDisabled();

  for (const [projectId, challenge] of [[compiler, 'Ambiguous tokens'], [service, 'Pool saturation']] as const) {
    await page.goto('/insights?projectId=' + projectId);
    await expect(page.getByLabel('Markdown content')).toHaveAttribute('placeholder', new RegExp(challenge));
    await expect(page.getByLabel('Markdown content')).toHaveValue('');
    await page.goto('/overview?projectId=' + projectId + '&from=2025-01-01&to=2025-01-05');
    await expect(page.locator('.activity-calendar .metric-heading')).toHaveText('Development activity');
  }
  await page.goto('/overview?projectId=' + empty + '&from=2025-01-01&to=2025-01-05');
  await expect(page.getByRole('link', { name: 'Log a session', exact: true }).first()).toHaveAttribute('title', /Mock AI.*Finalize a session/);
});

test('navigates 36 finalized Journey stations and opens original records', async ({ page, ownerHeaders: headers }) => {
  const response = await page.request.post('/api/v1/projects', { headers, data: { name: 'Journey ' + randomUUID() } });
  expect(response.status()).toBe(201);
  const projectId = (await response.json()).data.id as string;
  async function addSession(index: number) {
    const sessionDate = new Date(Date.UTC(2025, 0, index + 1)).toISOString().slice(0, 10);
    const session = await page.request.post('/api/v1/sessions', { headers, data: {
      projectId, sessionDate, status: 'final', title: 'Journey session ' + (index + 1), workSummary: 'Recorded test activity.',
    } });
    expect(session.status()).toBe(201);
    return (await session.json()).data.id as string;
  }
  const firstSession = await addSession(0);
  for (let index = 1; index < 36; index++) await addSession(index);
  await page.goto('/journey?projectId=' + projectId);
  await expect(page.getByRole('heading', { name: 'Development Journey' })).toBeVisible();
  const stations = page.locator('.journey-station');
  await expect(stations).toHaveCount(36);
  if (process.env.E2E_CAPTURE) {
    const frameInterval = () => page.evaluate(() => new Promise<number>(resolve => {
      const samples: number[] = [];
      let previous = 0;
      function frame(now: number) {
        if (previous) samples.push(now - previous);
        previous = now;
        if (samples.length < 60) requestAnimationFrame(frame);
        else resolve(samples.sort((a, b) => a - b)[56] ?? 0);
      }
      requestAnimationFrame(frame);
    }));
    const animated = await frameInterval();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const staticInterval = await frameInterval();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    console.log(`Journey 36-station p95 frame interval ${animated.toFixed(1)} ms animated, ${staticInterval.toFixed(1)} ms with reduced motion`);
    await page.screenshot({ path: 'test-results/journey-release-desktop.png', fullPage: true });
  }
  const ranges = await stations.evaluateAll(nodes => nodes.map(node => {
    const { left, right } = node.getBoundingClientRect();
    return { left, right };
  }));
  expect(ranges.slice(1).every(({ left }, index) => left >= (ranges[index]?.right ?? Infinity))).toBe(true);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  const inspector = page.getByRole('complementary', { name: 'Station inspector' });
  await stations.first().click();
  await expect(inspector).toBeVisible();
  await expect.poll(() => stations.first().evaluate(node => {
    const card = node.getBoundingClientRect();
    const canvas = node.closest('.journey-flow')!.getBoundingClientRect();
    return card.left >= canvas.left && card.right <= canvas.right;
  })).toBe(true);
  await inspector.getByRole('button', { name: 'Close inspector' }).click();
  await stations.first().focus();
  await page.keyboard.press('Enter');
  await expect(inspector).toBeVisible();
  await expect(stations.first()).toContainText('Recorded test activity.');
  const firstSource = inspector.getByRole('link', { name: 'Journey session 1', exact: false });
  await expect(firstSource).toHaveAttribute('href', /^\/sessions\/\d+$/);
  await expect(inspector.getByRole('link', { name: 'Recorded test activity.' })).toHaveAttribute('href', (await firstSource.getAttribute('href'))!);
  const refresh = page.waitForResponse(response => new URL(response.url()).pathname === '/api/v1/journey');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  expect((await refresh).ok()).toBe(true);
  await expect(firstSource).toBeVisible();
  await expect(inspector.getByRole('button', { name: 'Close inspector' })).toBeFocused();
  const viewport = page.locator('.react-flow__viewport');
  const transform = await viewport.evaluate(node => getComputedStyle(node).transform);
  const amended = await page.request.patch('/api/v1/sessions/' + firstSession, {
    headers, data: { workSummary: 'Amended test activity.' },
  });
  expect(amended.ok()).toBe(true);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(inspector.getByRole('link', { name: 'Amended test activity.' })).toBeVisible();
  await expect(inspector.getByRole('button', { name: 'Close inspector' })).toBeFocused();
  expect(await viewport.evaluate(node => getComputedStyle(node).transform)).toBe(transform);
  await page.keyboard.press('Escape');
  await expect(stations.first()).toBeFocused();
  const pane = await page.locator('.react-flow__pane').boundingBox();
  expect(pane).not.toBeNull();
  const positionBeforePan = await viewport.evaluate(node => getComputedStyle(node).transform);
  await page.mouse.move(pane!.x + 30, pane!.y + 80);
  await page.mouse.down();
  await page.mouse.move(pane!.x + 170, pane!.y + 90, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => viewport.evaluate(node => getComputedStyle(node).transform)).not.toBe(positionBeforePan);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(page.getByTitle('Canvas zoom')).not.toHaveText('100%');
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await expect(page.getByTitle('Canvas zoom')).toHaveText('100%');
  await page.getByRole('button', { name: 'Current position', exact: true }).click();
  await expect(page.locator('.react-flow__minimap')).toBeVisible();
  await page.getByRole('button', { name: 'Fit to view' }).click();
  await page.getByRole('button', { name: 'Focused view' }).click();
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 320, height: 800 });
  await page.getByRole('button', { name: 'Weekly', exact: true }).click();
  await expect(stations.first()).toBeVisible();
  await expect(stations.nth(0)).toContainText('Jan 5, 2025');
  await expect(stations.nth(1)).toContainText('Jan 6');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole('button', { name: 'Project Evolution', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Generate Evolution' })).toBeEnabled();
  await expect(page.getByRole('heading', { name: 'Chronological history' })).toBeVisible();
  await expect(stations).toHaveCount(36);
  await stations.last().focus();
  await page.keyboard.press('Enter');
  await expect(inspector.getByRole('link', { name: /^Journey session 36/ })).toHaveAttribute('href', /^\/sessions\/\d+$/);
  await expect(page).toHaveURL(/mode=evolution/);
  if (process.env.E2E_CAPTURE) await page.screenshot({ path: 'test-results/journey-evolution-fallback-mobile.png', fullPage: true });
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

test('reopens saved Evolution and retains its sources through a failed refresh', async ({ page, ownerHeaders: headers }) => {
  const project = await page.request.post('/api/v1/projects', { headers, data: { name: 'Evolution ' + randomUUID() } });
  expect(project.status()).toBe(201);
  const projectId = (await project.json()).data.id as string;
  const source = await page.request.post('/api/v1/sessions', { headers, data: {
    projectId, sessionDate: '2025-01-04', title: 'Original Evolution source', workSummary: 'Recorded setup.', status: 'final',
  } });
  expect(source.status()).toBe(201);
  const sourceId = (await source.json()).data.id as string;
  const unavailableId = '9223372036854775807';
  const saved: Evolution = { status: 'outdated', revision: 1, generatedAt: '2025-01-05T08:00:00Z',
    eligibility: { eligible: true, reason: null }, stages: [{ id: 'stage-1', title: 'Recorded setup', summary: 'Fixture stage summary.',
      startDate: '2025-01-04', endDate: '2025-01-04', recordedMinutes: null,
      accomplishments: [{ text: 'Configured initial tooling.', sessionIds: [sourceId] }], concepts: [],
      sources: [{ sessionId: sourceId, state: 'available' }, { sessionId: unavailableId, state: 'unavailable' }],
      currentSources: [{ id: sourceId, title: 'Original Evolution source', sessionDate: '2025-01-04', recordedMinutes: null,
        work: 'Recorded setup.', learning: null, challenges: [], concepts: [] }] }] };
  let result: Evolution = { status: 'empty', revision: null, generatedAt: null,
    eligibility: { eligible: false, reason: 'INSUFFICIENT_HISTORY' }, stages: [] };
  let requests = 0;
  let finishCancelled: (() => void) | undefined;
  const endpoint = '**/api/v1/projects/' + projectId + '/evolution';
  await page.route(endpoint, route => route.fulfill({ json: { data: result } }));
  await page.route(endpoint + '/generate', route => {
    requests++;
    if (requests === 3) {
      expect(route.request().postDataJSON()).toMatchObject({ expectedRevision: 2 });
      return new Promise<void>(resolve => { finishCancelled = resolve; }).then(() => route.abort().catch(() => {}));
    }
    expect(route.request().postDataJSON()).toMatchObject({ expectedRevision: 1 });
    if (requests === 1) return route.fulfill({ status: 502, json: { error: { code: 'AI_INVALID_RESPONSE', message: 'Fixture generation failed.' } } });
    result = { ...result, status: 'current', revision: 2, stages: result.stages.map(stage => ({ ...stage, title: 'Refreshed setup' })) };
    return route.fulfill({ json: { data: result } });
  });
  await page.goto('/journey?mode=evolution&projectId=' + projectId);
  await expect(page.getByText('Finalize at least three documented sessions across two days to generate stages.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Generate Evolution' })).toBeDisabled();
  await expect(page.locator('.journey-station')).toHaveCount(1);
  expect(requests).toBe(0);
  result = saved;
  await page.reload();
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
  const evidence = inspector.getByRole('heading', { name: 'Accomplishments' }).locator('..');
  await expect(evidence.getByText('Configured initial tooling.')).toBeVisible();
  await evidence.getByRole('link', { name: 'Session ' + sourceId, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Original Evolution source' })).toBeVisible();
  await page.goBack();
  await expect(savedStation).toBeVisible();
  expect(requests).toBe(1);
  await page.getByRole('button', { name: 'Refresh Evolution' }).click();
  await expect(page.getByRole('button', { name: /Refreshed setup/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: /Refreshed setup/ })).toBeVisible();
  expect(requests).toBe(2);
  await page.getByRole('button', { name: 'Refresh Evolution' }).click();
  const cancel = page.getByRole('button', { name: 'Cancel generation' });
  await expect(cancel).toBeVisible();
  await expect.poll(() => requests).toBe(3);
  await cancel.click();
  finishCancelled?.();
  await expect(page.getByRole('button', { name: /Refreshed setup/ })).toBeVisible();
  await expect(cancel).toHaveCount(0);
});
