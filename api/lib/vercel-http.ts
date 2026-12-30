import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Vercel Node 函数的 (req, res) 类型，与 `@vercel/node` 导出的同名类型一致。
 *
 * 放在仓库里是为了不依赖 `@vercel/node`：这里只用到类型，而那个包会带进整套
 * 构建器（tar 7、undici 5 等固定在旧版本的间接依赖）。运行时的 query / cookies /
 * body 和 send / json / status / redirect 由 Vercel 平台注入，不来自这个文件。
 */
export type VercelRequest = IncomingMessage & {
  query: { [key: string]: string | string[] };
  cookies: { [key: string]: string };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 与 @vercel/node 一致：body 由各 handler 自行校验
  body: any;
};

export type VercelResponse = ServerResponse & {
  send: (body: unknown) => VercelResponse;
  json: (jsonBody: unknown) => VercelResponse;
  status: (statusCode: number) => VercelResponse;
  redirect: (statusOrUrl: string | number, url?: string) => VercelResponse;
};
