// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '../lib/vercel-http.js';

/**
 * 守护测试：/api/fetch-title 只给已登录且在白名单内的用户用。
 * 不鉴权时任何人都能让函数去抓取并解析任意网页。
 */
const { verifyAuth, fetchPublicPage } = vi.hoisted(() => ({
  verifyAuth: vi.fn(),
  fetchPublicPage: vi.fn(),
}));

vi.mock('../lib/auth.js', () => ({ verifyAuth }));
vi.mock('../lib/public-page.js', () => ({ fetchPublicPage }));

import handler from '../fetch-title.js';

function makeRes() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(body: unknown) {
      res.body = body;
      return res;
    },
  };
  return res;
}

function makeReq(query: Record<string, string>, method = 'GET', authorization?: string) {
  return {
    method,
    query,
    headers: authorization ? { authorization } : {},
  } as unknown as VercelRequest;
}

describe('/api/fetch-title', () => {
  beforeEach(() => {
    verifyAuth.mockReset();
    fetchPublicPage.mockReset();
  });

  it('rejects requests without a valid session and never fetches the page', async () => {
    verifyAuth.mockResolvedValue({ success: false, error: 'Missing authorization token' });
    const res = makeRes();

    await handler(makeReq({ url: 'https://example.com' }), res as unknown as VercelResponse);

    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ title: null, error: 'Missing authorization token' });
    expect(fetchPublicPage).not.toHaveBeenCalled();
  });

  it('returns the page title for an authorized user', async () => {
    verifyAuth.mockResolvedValue({ success: true, userId: 'u1', userEmail: 'a@example.com' });
    fetchPublicPage.mockResolvedValue({
      body: Buffer.from('<meta property="og:title" content="Example Title">'),
      contentType: 'text/html',
    });
    const res = makeRes();

    await handler(
      makeReq({ url: 'https://example.com' }, 'GET', 'Bearer token'),
      res as unknown as VercelResponse,
    );

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ title: 'Example Title' });
    expect(fetchPublicPage).toHaveBeenCalledWith(
      'https://example.com',
      expect.objectContaining({ timeoutMs: 5000 }),
    );
  });

  it('returns a null title when the page cannot be fetched, so the client falls back', async () => {
    verifyAuth.mockResolvedValue({ success: true, userId: 'u1', userEmail: 'a@example.com' });
    fetchPublicPage.mockRejectedValue(new Error('HTTP 404'));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = makeRes();

    await handler(
      makeReq({ url: 'https://example.com' }, 'GET', 'Bearer token'),
      res as unknown as VercelResponse,
    );

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ title: null });
    consoleError.mockRestore();
  });

  it('answers 405 to other methods before checking auth', async () => {
    const res = makeRes();

    await handler(makeReq({ url: 'https://example.com' }, 'POST'), res as unknown as VercelResponse);

    expect(res.statusCode).toBe(405);
    expect(verifyAuth).not.toHaveBeenCalled();
    expect(fetchPublicPage).not.toHaveBeenCalled();
  });
});
