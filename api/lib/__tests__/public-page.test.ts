// @vitest-environment node
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { fetchPublicPage, isPublicAddress } from '../public-page.js';

let server: Server | undefined;

async function serve(listener: RequestListener): Promise<string> {
  server = createServer(listener);
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const options = { timeoutMs: 2000, maxBytes: 1000 };
const local = {
  ...options,
  isAllowedAddress: (address: string) => address === '127.0.0.1' || address === '::1',
};

afterEach(() => {
  server?.closeAllConnections();
  server?.close();
  server = undefined;
});

describe('isPublicAddress', () => {
  it('refuses private, loopback, link-local, metadata and mapped addresses', () => {
    for (const address of [
      '127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1',
      '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'fd00::1',
      '::ffff:127.0.0.1', '::ffff:8.8.8.8', '64:ff9b::7f00:1', '2002:7f00:1::', '2001:db8::1', 'localhost', '',
    ]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
    for (const address of ['8.8.8.8', '172.32.0.1', '100.128.0.1', '2606:4700:4700::1111']) {
      expect(isPublicAddress(address), address).toBe(true);
    }
  });
});

describe('fetchPublicPage', () => {
  it('never connects to a non-public address, by IP, by name or by redirect', async () => {
    let hits = 0;
    const origin = await serve((_req, res) => {
      hits += 1;
      res.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data/' }).end();
    });
    const port = new URL(origin).port;

    await expect(fetchPublicPage(origin, options)).rejects.toThrow('not a public address');
    await expect(fetchPublicPage(`http://0x7f.1:${port}`, options)).rejects.toThrow('not a public address');
    await expect(fetchPublicPage(`http://localhost:${port}`, options)).rejects.toThrow('public address');
    await expect(fetchPublicPage('file:///etc/passwd', options)).rejects.toThrow('Unsupported protocol');
    expect(hits).toBe(0);

    await expect(fetchPublicPage(origin, local)).rejects.toThrow('169.254.169.254 is not a public address');
    expect(hits).toBe(1);
  });

  it('resolves names, follows redirects, sends the headers and unpacks gzip', async () => {
    const origin = await serve((req, res) => {
      if (req.url === '/') return void res.writeHead(301, { location: '/page' }).end();
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-encoding': 'gzip' });
      res.end(gzipSync(`${req.url} ${req.headers['user-agent']}`));
    });
    const page = await fetchPublicPage(origin.replace('127.0.0.1', 'localhost'), { ...local, headers: { 'user-agent': 'AIS' } });
    expect(page.body.toString()).toBe('/page AIS');
    expect(page.contentType).toBe('text/html; charset=utf-8');
  });

  it('stops at maxBytes, after unpacking', async () => {
    const origin = await serve((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' });
      res.end(gzipSync(Buffer.alloc(5_000_000, 'a')));
    });
    expect((await fetchPublicPage(origin, local)).body).toHaveLength(1000);
  });

  it('rejects error statuses, other content types, redirect loops and slow pages', async () => {
    const origin = await serve((req, res) => {
      if (req.url === '/404') res.writeHead(404, { 'content-type': 'text/html' }).end('x');
      else if (req.url === '/pdf') res.writeHead(200, { 'content-type': 'application/pdf' }).end('x');
      else if (req.url === '/loop') res.writeHead(302, { location: '/loop' }).end();
      else res.writeHead(200, { 'content-type': 'text/html' }).write('partial');
    });
    await expect(fetchPublicPage(`${origin}/404`, local)).rejects.toThrow('HTTP 404');
    await expect(fetchPublicPage(`${origin}/pdf`, local)).rejects.toThrow('Not a web page');
    await expect(fetchPublicPage(`${origin}/loop`, local)).rejects.toThrow('Too many redirects');
    await expect(fetchPublicPage(`${origin}/slow`, { ...local, timeoutMs: 200 })).rejects.toThrow(/abort|timeout/i);
  });
});
