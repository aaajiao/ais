/**
 * Reads the title out of a fetched HTML page.
 */

import { parse, type DefaultTreeAdapterTypes } from 'parse5';

type Node = DefaultTreeAdapterTypes.Node;
type Element = DefaultTreeAdapterTypes.Element;

/** Decodes with the page's own charset: BOM, HTTP header, <meta>, then UTF-8. */
export function decodeHtml(body: Buffer, contentType: string): string {
  const declared = /charset\s*=\s*["']?\s*([\w-]+)/i;
  let charset = 'utf-8';
  if (body[0] === 0xff && body[1] === 0xfe) charset = 'utf-16le';
  else if (body[0] === 0xfe && body[1] === 0xff) charset = 'utf-16be';
  else if (!(body[0] === 0xef && body[1] === 0xbb && body[2] === 0xbf)) {
    const metaTags = body.toString('latin1', 0, 4096).match(/<meta\b[^>]*>/gi) ?? [];
    charset = (declared.exec(contentType) ?? declared.exec(metaTags.join('')))?.[1] ?? charset;
  }
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return new TextDecoder().decode(body);
  }
}

function attribute(element: Element, name: string): string | undefined {
  return element.attrs.find((attr) => attr.name === name)?.value;
}

/** og:title, then twitter:title, dc.title, <title>, <meta name="title">. */
export function extractPageTitle(html: string): string | null {
  const meta = new Map<string, string>();
  let titleTag = '';

  // An explicit stack: page nesting depth is up to the page.
  const stack: Node[] = [parse(html)];
  for (let node = stack.pop(); node; node = stack.pop()) {
    if ('tagName' in node) {
      if (node.tagName === 'meta') {
        const name = (attribute(node, 'property') || attribute(node, 'name'))?.toLowerCase();
        const content = (attribute(node, 'content') ?? attribute(node, 'value'))?.trim();
        if (name && content && !meta.has(name)) meta.set(name, content);
      } else if (node.tagName === 'title' && !titleTag) {
        titleTag = node.childNodes
          .map((child) => ('value' in child ? child.value : ''))
          .join('')
          .trim();
      }
    }
    if ('childNodes' in node) {
      for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]);
    }
  }

  return meta.get('og:title')
    || meta.get('twitter:title')
    || meta.get('dc.title')
    || titleTag
    || meta.get('title')
    || null;
}
