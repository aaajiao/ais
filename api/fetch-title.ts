/**
 * API endpoint to fetch webpage title using open-graph-scraper
 * GET /api/fetch-title?url=https://example.com
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import ogs from 'open-graph-scraper';
import { verifyAuth } from './lib/auth.js';

// Record the managed runtime patch in private deployment logs on cold start.
if (process.env.VERCEL === '1') {
  console.info(`[runtime] node=${process.version}`);
}

// Use Node.js runtime for open-graph-scraper compatibility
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
  // function fetch and parse arbitrary pages (open-graph-scraper -> cheerio ->
  // parse5 7, which has an unfixed DoS advisory, GHSA-wp8c-jm64-5g84).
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
    const data = await ogs({
      url,
      timeout: 5, // 5 seconds timeout
      fetchOptions: {
        headers: {
          'user-agent': 'Mozilla/5.0 (compatible; AIS/1.0; +https://github.com/aaajiao)',
          'accept-language': 'en-US,en;q=0.9,zh-CN;q=0.8,zh;q=0.7',
        },
      },
    });

    if (data.error) {
      // Return null title on error, let client handle fallback
      return res.json({ title: null });
    }

    // Priority: og:title > twitter:title > dc:title > page title
    const title = data.result.ogTitle
      || data.result.twitterTitle
      || data.result.dcTitle
      || null;

    return res.json({ title });
  } catch (error) {
    console.error('[fetch-title] Error:', error);
    // Return null title on error, let client handle fallback
    return res.json({ title: null });
  }
}
