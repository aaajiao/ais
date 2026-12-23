/**
 * Fetches a web page that a user pasted a link to.
 *
 * Only public addresses are reachable: the address is checked at connection
 * time, on every redirect, so neither an IP literal, a DNS name nor a redirect
 * can point the function at itself or at a private network.
 */

import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';

const MAX_REDIRECTS = 10;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

const nonPublic = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) {
  nonPublic.addSubnet(network, prefix, 'ipv4');
}
// Everything outside 2000::/3 is refused below; these are the exceptions inside it.
for (const [network, prefix] of [
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20],
] as const) {
  nonPublic.addSubnet(network, prefix, 'ipv6');
}
const globalUnicast = new BlockList();
globalUnicast.addSubnet('2000::', 3, 'ipv6');

export function isPublicAddress(address: string): boolean {
  switch (isIP(address)) {
    case 4:
      return !nonPublic.check(address, 'ipv4');
    case 6:
      return globalUnicast.check(address, 'ipv6') && !nonPublic.check(address, 'ipv6');
    default:
      return false;
  }
}

interface FetchPageOptions {
  timeoutMs: number;
  /** Reading stops here; what has arrived by then is returned. */
  maxBytes: number;
  headers?: Record<string, string>;
  /** Tests only: lets them reach a server on localhost. */
  isAllowedAddress?: (address: string) => boolean;
}

export interface FetchedPage {
  body: Buffer;
  contentType: string;
}

function guardedLookup(isAllowed: (address: string) => boolean): LookupFunction {
  return (hostname, options, callback) => {
    dnsLookup(hostname, { ...options, all: true }, (error, result) => {
      const addresses = result as LookupAddress[];
      if (error) {
        callback(error, '', 0);
      } else if (addresses.length === 0 || addresses.some(({ address }) => !isAllowed(address))) {
        callback(new Error(`${hostname} does not resolve to a public address`), '', 0);
      } else if (options.all) {
        callback(null, addresses);
      } else {
        callback(null, addresses[0].address, addresses[0].family);
      }
    });
  };
}

function send(
  url: URL,
  headers: Record<string, string>,
  signal: AbortSignal,
  isAllowed: (address: string) => boolean,
): Promise<IncomingMessage> {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`Unsupported protocol ${url.protocol}`);
  }
  // The lookup below is skipped for IP literals, so check those here.
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && !isAllowed(host)) {
    throw new Error(`${host} is not a public address`);
  }
  const request = url.protocol === 'https:' ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    request(url, { headers, signal, agent: false, lookup: guardedLookup(isAllowed) }, resolve)
      .on('error', reject)
      .end();
  });
}

function decoded(response: IncomingMessage): AsyncIterable<Buffer> {
  // pipe() does not forward errors, and an aborted response must end the read.
  const through = (stream: ReturnType<typeof createGunzip>) => {
    response.on('error', (error) => stream.destroy(error));
    return response.pipe(stream);
  };
  switch (response.headers['content-encoding']?.trim().toLowerCase()) {
    case 'gzip':
    case 'x-gzip':
      return through(createGunzip());
    case 'br':
      return through(createBrotliDecompress());
    case 'deflate':
      return through(createInflate());
    default:
      return response;
  }
}

export async function fetchPublicPage(
  pageUrl: string,
  { timeoutMs, maxBytes, headers = {}, isAllowedAddress = isPublicAddress }: FetchPageOptions,
): Promise<FetchedPage> {
  const signal = AbortSignal.timeout(timeoutMs);
  const requestHeaders = { accept: 'text/html', 'accept-encoding': 'gzip, br', ...headers };

  let url = new URL(pageUrl);
  let response = await send(url, requestHeaders, signal, isAllowedAddress);
  for (let redirects = 0; ; redirects++) {
    const { location } = response.headers;
    if (!location || !REDIRECT_STATUSES.has(response.statusCode ?? 0)) break;
    response.destroy();
    if (redirects === MAX_REDIRECTS) throw new Error('Too many redirects');
    url = new URL(location, url);
    response = await send(url, requestHeaders, signal, isAllowedAddress);
  }

  try {
    const status = response.statusCode ?? 0;
    if (status < 200 || status > 299) throw new Error(`HTTP ${status}`);
    const contentType = response.headers['content-type'] ?? '';
    if (contentType && !/^\s*(text\/|application\/xhtml\+xml)/i.test(contentType)) {
      throw new Error(`Not a web page: ${contentType}`);
    }

    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of decoded(response)) {
      chunks.push(chunk);
      size += chunk.length;
      if (size >= maxBytes) break;
    }
    return { body: Buffer.concat(chunks).subarray(0, maxBytes), contentType };
  } finally {
    response.destroy();
  }
}
