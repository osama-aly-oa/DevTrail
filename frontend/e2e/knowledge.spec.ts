import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { test } from './owner-fixture';

test('browses finalized knowledge, filters topics and returns to the original session', async ({ page, ownerHeaders }) => {
  const suffix = randomUUID().slice(0, 8);
  const projectName = 'Query planner';
  const created = await page.request.post('/api/v1/projects', { headers: ownerHeaders, data: { name: projectName } });
  expect(created.status()).toBe(201);
  const projectId: string = (await created.json()).data.id;
  const topic = 'Index design';
  const note = 'Reading an execution plan';
  const longText = Array.from({ length: 36 }, (_, index) => 'Observation ' + (index + 1) + ' from the saved plan.').join('\n\n');
  const texts = [
    [note + '\n\nThe plan shows which rows a scan visits before applying its filter.\n\n' + longText,
      'Reproducing the slow lookup\n\nThe test dataset needed repeated customer IDs to reproduce the timing seen in the session.'],
    ['Comparing composite indexes\n\nColumn order affects which predicates can narrow the scan.',
      'Locating redundant indexes\n\nTwo indexes shared a leading column. I recorded their definitions before comparing their usage.'],
    ['Checking row estimates\n\nCompare estimated and actual rows at the first join where they diverge.',
      'Tracking a lock wait\n\nThe waiting query was reading from the same table as the open transaction.'],
  ];
  let source = '';
  for (const [index, fields] of texts.entries()) {
    const result = await page.request.post('/api/v1/sessions', { headers: ownerHeaders, data: {
      title: 'Query analysis ' + (index + 1), projectId, status: 'final', workSummary: 'Reviewed the query plan.',
      sessionDate: '2024-02-' + (29 - index), learningNotes: fields[0], challenges: fields[1],
      tags: index === 2 ? ['Query planning'] : [topic, 'PostgreSQL'],
    } });
    expect(result.status()).toBe(201);
    if (!index) source = (await result.json()).data.id;
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/overview');
  await page.getByRole('navigation', { name: 'Workspace navigation' }).getByRole('link', { name: 'Knowledge Hub' }).click();
  await expect(page.getByRole('heading', { name: 'Knowledge Hub', exact: true })).toBeVisible();
  await expect(page.locator('.knowledge-card').first()).toBeVisible();
  const capture = async (name: string) => {
    if (process.env.E2E_CAPTURE) await page.screenshot({ path: '../build/phase06/' + name + '.png', animations: 'disabled' });
  };
  await capture('default');
  await page.getByLabel('Project', { exact: true }).selectOption(projectId);
  await expect(page.locator('.knowledge-card')).toHaveCount(6);
  const grid = page.locator('.knowledge-grid');
  const columns = () => grid.evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length);
  expect(await columns()).toBe(3);
  await page.getByRole('button', { name: topic + ' 4', exact: true }).click();
  await expect(page.getByLabel('Topic', { exact: true })).toHaveValue(topic);
  await expect(page.locator('.knowledge-card')).toHaveCount(4);
  await capture('active-topic');
  await page.getByRole('button', { name: 'Reproducing the slow lookup', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await capture('detail-drawer');
  await page.getByRole('button', { name: 'Close detail drawer' }).click();
  await page.getByLabel('From date').fill('2024-02-28');
  await page.getByLabel('To date').fill('2024-02-29');
  await page.getByLabel('Sort by').selectOption('oldest');
  await expect(page.locator('.knowledge-card').first()).toContainText('Locating redundant indexes');
  await page.getByRole('button', { name: 'Learning Notes', exact: true }).click();
  await page.getByRole('searchbox').fill('execution');
  await page.getByRole('searchbox').press('Enter');
  await expect(page.locator('.knowledge-card')).toHaveCount(1);
  const trigger = page.getByRole('button', { name: note, exact: true });
  await trigger.focus();
  await trigger.press('Enter');
  const drawer = page.getByRole('dialog', { name: note });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText('Observation 36 from the saved plan.')).toBeAttached();
  await drawer.getByText('Observation 36 from the saved plan.').scrollIntoViewIfNeeded();
  await expect(drawer.getByText('Observation 36 from the saved plan.')).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await page.getByRole('button', { name: 'Toggle light and dark theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.setViewportSize({ width: 1000, height: 800 });
  expect(await columns()).toBe(2);
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await columns()).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await trigger.click();
  await expect(drawer).toBeVisible();
  await capture('mobile-drawer');
  await drawer.getByRole('link', { name: 'Open source session' }).click();
  await expect(page).toHaveURL(new RegExp('/sessions/' + source + '$'));
  await expect(page.getByRole('heading', { name: 'Query analysis 1' })).toBeVisible();
  await page.goBack();
  await page.getByRole('searchbox').fill('missing-' + suffix);
  await page.getByRole('searchbox').press('Enter');
  await expect(page.getByText('No knowledge matches these filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL(/\/knowledge$/);
  await expect(page.locator('.knowledge-card').first()).toBeVisible();
  await capture('mobile-library');
});

test('pages matching entries and refreshes a changed or deleted source on window focus', async ({ page, ownerHeaders }) => {
  const created = await page.request.post('/api/v1/projects', { headers: ownerHeaders, data: { name: 'Search paging' } });
  expect(created.status()).toBe(201);
  const projectId: string = (await created.json()).data.id;
  let source = '';
  for (let index = 0; index < 11; index++) {
    const response = await page.request.post('/api/v1/sessions', { headers: ownerHeaders, data: { projectId,
      status: 'final', sessionDate: '2024-01-' + String(index + 1).padStart(2, '0'), title: 'Session ' + index,
      workSummary: 'Reviewed parser behavior.', challenges: 'Challenge ' + index, learningNotes: 'Note ' + index } });
    expect(response.status()).toBe(201);
    if (!index) source = (await response.json()).data.id;
  }
  await page.goto('/knowledge?projectId=' + projectId);
  await expect(page.locator('.knowledge-card')).toHaveCount(20);
  await page.getByRole('link', { name: 'Next page' }).click();
  await expect(page.locator('.knowledge-card')).toHaveCount(2);
  await page.getByRole('button', { name: 'Note 0', exact: true }).click();
  const patch = await page.request.patch('/api/v1/sessions/' + source, {
    headers: ownerHeaders, data: { learningNotes: 'Updated source note' },
  });
  expect(patch.status()).toBe(200);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('dialog', { name: 'Updated source note' })).toBeVisible();
  expect((await page.request.delete('/api/v1/sessions/' + source, { headers: ownerHeaders })).status()).toBe(204);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('link', { name: 'First page' }).click();
  await expect(page.locator('.knowledge-card')).toHaveCount(20);
  await expect(page.getByRole('link', { name: 'Next page' })).toHaveCount(0);
});

test('shows loading, a retryable failure and the empty library', async ({ page, ownerHeaders }) => {
  expect(ownerHeaders.Origin).toBeTruthy();
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  let attempts = 0;
  await page.route('**/api/v1/knowledge*', async route => {
    if (++attempts === 1) {
      await pending;
      await route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Library temporarily unavailable.' } } });
    } else {
      await route.fulfill({ json: { data: [], pagination: { offset: 0, limit: 20, hasMore: false },
        total: 0, topics: [], summary: { learningNotes: 0, challenges: 0, topics: 0 } } });
    }
  });
  await page.goto('/knowledge');
  await expect(page.getByText('Loading knowledge…')).toBeVisible();
  release();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('No knowledge yet.')).toBeVisible();
});
