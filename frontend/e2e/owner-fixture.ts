import { expect, test as base } from '@playwright/test';
import type { BrowserContext } from '@playwright/test';

type Headers = Record<string, string>;
type OwnerSession = { cookies: Awaited<ReturnType<BrowserContext['cookies']>>; headers: Headers };

export const test = base.extend<{ ownerHeaders: Headers }, { ownerSession: OwnerSession }>({
  ownerSession: [async ({ browser }, provide, worker) => {
    const baseURL = worker.project.use.baseURL;
    if (!baseURL) throw new Error('Configure a base URL for the authenticated browser fixtures.');
    const context = await browser.newContext({ baseURL });
    let owner: OwnerSession;
    try {
      const response = await context.request.post('/api/v1/auth/login', {
        headers: { Origin: baseURL },
        data: { username: process.env.E2E_OWNER_USERNAME, password: process.env.E2E_OWNER_PASSWORD },
      });
      expect(response.status()).toBe(200);
      const { data } = await response.json() as { data: { csrfToken: string } };
      owner = { cookies: await context.cookies(), headers: { Origin: baseURL, 'X-CSRF-Token': data.csrfToken } };
    } finally {
      await context.close();
    }
    await provide(owner);
  }, { scope: 'worker' }],
  ownerHeaders: async ({ page, ownerSession }, provide) => {
    await page.context().addCookies(ownerSession.cookies);
    await provide(ownerSession.headers);
  },
});
