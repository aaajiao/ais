// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { decodeHtml, extractPageTitle } from '../page-title.js';

describe('extractPageTitle', () => {
  it('prefers og:title, then twitter:title, dc.title, <title>, meta title', () => {
    const tags = [
      '<meta property="og:title" content="OG">',
      '<meta name="twitter:title" content="Twitter">',
      '<meta name="DC.title" content="DC">',
      '<title>Tag</title>',
      '<meta name="title" content="Meta">',
    ];
    const page = (from: number) => `<html><head>${tags.slice(from).reverse().join('')}</head></html>`;
    expect(tags.map((_, i) => extractPageTitle(page(i)))).toEqual(['OG', 'Twitter', 'DC', 'Tag', 'Meta']);
    expect(extractPageTitle('<html><body><p>No title</p></body></html>')).toBeNull();
  });

  it('decodes entities and ignores look-alikes in scripts, comments and attributes', () => {
    expect(extractPageTitle(`
      <!-- <title>comment</title> -->
      <script>var a = '<meta property="og:title" content="script">'</script>
      <div data-x='<meta property="og:title" content="attribute">'></div>
      <title> Tom &amp; Jerry&#39;s &eacute;t&eacute; </title>`)).toBe("Tom & Jerry's été");
  });

  it('skips an empty og:title', () => {
    expect(extractPageTitle('<meta property="og:title" content=""><title>Tag</title>')).toBe('Tag');
  });

  it('survives very deep nesting', () => {
    expect(extractPageTitle(`${'<div>'.repeat(20_000)}<title>Deep</title>`)).toBe('Deep');
  });
});

describe('decodeHtml', () => {
  // "中文" in GB18030 / GBK
  const gbk = Buffer.concat([Buffer.from('<title>'), Buffer.from([0xd6, 0xd0, 0xce, 0xc4]), Buffer.from('</title>')]);

  it('uses the charset of the HTTP header, then of <meta>, then UTF-8', () => {
    const inMeta = Buffer.concat([Buffer.from('<meta charset="gb2312">'), gbk]);
    const inHttpEquiv = Buffer.concat([
      Buffer.from('<meta http-equiv="Content-Type" content="text/html; charset=gbk">'), gbk,
    ]);
    expect(extractPageTitle(decodeHtml(gbk, 'text/html; charset=GB18030'))).toBe('中文');
    expect(extractPageTitle(decodeHtml(inMeta, 'text/html'))).toBe('中文');
    expect(extractPageTitle(decodeHtml(inHttpEquiv, ''))).toBe('中文');
    expect(extractPageTitle(decodeHtml(Buffer.from('<title>中文</title>'), 'text/html'))).toBe('中文');
  });

  it('falls back to UTF-8 for an unknown charset', () => {
    expect(decodeHtml(Buffer.from('é'), 'text/html; charset=nonsense')).toBe('é');
  });
});
