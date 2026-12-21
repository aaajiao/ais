// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * 守护测试：/api/fetch-title 只给已登录且在白名单内的用户用。
 * 不鉴权时任何人都能让函数去抓取并解析任意网页
 * （open-graph-scraper → cheerio → parse5 7，有未修复的 DoS 公告 GHSA-wp8c-jm64-5g84）。
 */
const { verifyAuth, ogs } = vi.hoisted(() => ({
  verifyAuth: vi.fn(),
  ogs: vi.fn(),
}));

vi.mock('../lib/auth.js', () => ({ verifyAuth }));
vi.mock('open-graph-scraper', () => ({ default: ogs }));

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
    ogs.mockReset();
  });

  it('rejects requests without a valid session and never fetches the page', async () => {
    verifyAuth.mockResolvedValue({ success: false, error: 'Missing authorization token' });
    const res = makeRes();

    await handler(makeReq({ url: 'https://example.com' }), res as unknown as VercelResponse);

    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ title: null, error: 'Missing authorization token' });
    expect(ogs).not.toHaveBeenCalled();
  });

  it('returns the page title for an authorized user', async () => {
    verifyAuth.mockResolvedValue({ success: true, userId: 'u1', userEmail: 'a@example.com' });
    ogs.mockResolvedValue({ error: false, result: { ogTitle: 'Example Title' } });
    const res = makeRes();

    await handler(
      makeReq({ url: 'https://example.com' }, 'GET', 'Bearer token'),
      res as unknown as VercelResponse,
    );

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ title: 'Example Title' });
    expect(ogs).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://example.com' }));
  });

  it('answers 405 to other methods before checking auth', async () => {
    const res = makeRes();

    await handler(makeReq({ url: 'https://example.com' }, 'POST'), res as unknown as VercelResponse);

    expect(res.statusCode).toBe(405);
    expect(verifyAuth).not.toHaveBeenCalled();
    expect(ogs).not.toHaveBeenCalled();
  });
});
