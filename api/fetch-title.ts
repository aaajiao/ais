/**
 * API endpoint to fetch a webpage's title
 * GET /api/fetch-title?url=https://example.com
 */

import type { VercelRequest, VercelResponse } from './lib/vercel-http.js';
import { verifyAuth } from './lib/auth.js';
import { decodeHtml, extractPageTitle } from './lib/page-title.js';
import { fetchPublicPage } from './lib/public-page.js';

// Record the managed runtime patch in private deployment logs on cold start.
if (process.env.VERCEL === '1') {
  console.info(`[runtime] node=${process.version}`);
}

// Node.js runtime: the page fetch checks addresses at connection time (node:dns)
export const config = {
  runtime: 'nodejs',
  maxDuration: 10,
};

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
) {
  if (req.method !== 'GET') {
    return res.status(405).json({ title: null, error: 'Method not allowed' });
  }

  // Signed-in, allow-listed users only: without this anyone could make the
  // function fetch and parse arbitrary pages.
  const authResult = await verifyAuth(req);
  if (!authResult.success) {
    return res.status(401).json({ title: null, error: authResult.error || 'Unauthorized' });
  }

  const { url } = req.query;

  if (!url || typeof url !== 'string') {
    return res.status(400).json({ title: null, error: 'Missing url parameter' });
  }

  // Validate URL format
  try {
    new URL(url);
  } catch {
    return res.status(400).json({ title: null, error: 'Invalid URL format' });
  }

  try {
    const { body, contentType } = await fetchPublicPage(url, {
      timeoutMs: 5000,
      maxBytes: 2 * 1024 * 1024,
      headers: {
        'user-agent': 'Mozilla/5.0 (compatible; AIS/1.0; +https://github.com/aaajiao)',
        'accept-language': 'en-US,en;q=0.9,zh-CN;q=0.8,zh;q=0.7',
      },
    });
    const title = extractPageTitle(decodeHtml(body, contentType));

    return res.json({ title });
  } catch (error) {
    console.error('[fetch-title] Error:', error);
    // Return null title on error, let client handle fallback
    return res.json({ title: null });
  }
}
