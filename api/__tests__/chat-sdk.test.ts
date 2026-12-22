// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAnthropic } from '@ai-sdk/anthropic';
import { DefaultChatTransport, readUIMessageStream, tool, type ToolSet, type UIMessage } from 'ai';
import { MockLanguageModelV4, simulateReadableStream } from 'ai/test';
import { z } from 'zod';
import handler from '../chat.js';
import * as auth from '../lib/auth.js';
import * as models from '../lib/model-provider.js';
import * as toolRegistry from '../tools/index.js';

type ModelStream = Awaited<ReturnType<MockLanguageModelV4['doStream']>>;
type ModelChunk = ModelStream['stream'] extends ReadableStream<infer Chunk> ? Chunk : never;

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

function step(chunks: ModelChunk[], reason: 'stop' | 'tool-calls' = 'stop'): ModelStream {
  return {
    stream: simulateReadableStream({
      chunks: [
        { type: 'stream-start', warnings: [] },
        ...chunks,
        { type: 'finish', finishReason: { unified: reason, raw: reason }, usage },
      ],
      initialDelayInMs: null,
      chunkDelayInMs: null,
    }),
  };
}

function textStep(): ModelStream {
  return step([
    { type: 'text-start', id: 'text-1' },
    { type: 'text-delta', id: 'text-1', delta: '找到 ' },
    { type: 'text-delta', id: 'text-1', delta: '**2** 件作品。' },
    { type: 'text-end', id: 'text-1' },
  ]);
}

function toolStep(toolName: string, toolCallId: string, input: object): ModelStream {
  return step([{ type: 'tool-call', toolCallId, toolName, input: JSON.stringify(input) }], 'tool-calls');
}

async function sendChat(model: string, thinkingEnabled = false, extraBody: Record<string, unknown> = {}) {
  // Exercise the HTTP/SSE boundary used by useChat without a server or any network request.
  const transport = new DefaultChatTransport({
    api: 'http://localhost/api/chat',
    body: { model, thinkingEnabled, ...extraBody },
    fetch: async (url, init) => {
      const response = await handler(new Request(url, init));
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('text/event-stream');
      return response;
    },
  });
  const stream = await transport.sendMessages({
    chatId: 'sdk-regression',
    trigger: 'submit-message',
    messageId: undefined,
    abortSignal: undefined,
    messages: [{ id: 'user-1', role: 'user', parts: [{ type: 'text', text: '查询 London 的作品' }] }],
  });
  const errors: unknown[] = [];
  const messages: UIMessage[] = [];
  for await (const message of readUIMessageStream({ stream, onError: error => errors.push(error) })) {
    messages.push(message);
  }
  return { messages, finalMessage: messages.at(-1), errors };
}

function installModel(model: MockLanguageModelV4, tools: ToolSet = {}) {
  vi.spyOn(models, 'getModel').mockReturnValue(model);
  // The reduced registry keeps real SDK schema validation/tool execution, without database writes.
  vi.spyOn(toolRegistry, 'createTools').mockReturnValue(tools as ReturnType<typeof toolRegistry.createTools>);
}

describe('AI SDK 7 chat HTTP stream and tool loop', () => {
  beforeEach(() => {
    vi.spyOn(auth, 'verifyAuth').mockResolvedValue({ success: true, userId: 'test-user' });
    vi.spyOn(models, 'getSupabase').mockReturnValue({} as ReturnType<typeof models.getSupabase>);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Unexpected network request'); }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const compaction = { contextManagement: { edits: [{ type: 'compact_20260112' }] } };

  it.each([
    ['gpt-6.1-sol', false, { openai: { reasoningEffort: 'low', reasoningSummary: null } }],
    ['gpt-6-astra', true, { openai: { reasoningEffort: 'high', reasoningSummary: null } }],
    ['claude-haiku-5-5', false, { anthropic: { thinking: { type: 'adaptive' }, effort: 'low', toolStreaming: false, ...compaction } }],
    ['claude-sonnet-5-5', true, { anthropic: { thinking: { type: 'adaptive' }, effort: 'high', toolStreaming: false, ...compaction } }],
  ] as const)('streams %s text and preserves provider options (thinking %s)', async (modelId, thinking, options) => {
    const model = new MockLanguageModelV4({ doStream: textStep() });
    installModel(model);

    const result = await sendChat(modelId, thinking);

    expect(result.errors).toEqual([]);
    expect(result.finalMessage?.parts).toContainEqual({ type: 'text', text: '找到 **2** 件作品。', state: 'done' });
    expect(model.doStreamCalls).toHaveLength(1);
    expect(model.doStreamCalls[0].providerOptions).toEqual(options);
    expect(model.doStreamCalls[0].prompt[0]).toMatchObject({ role: 'system' });
    if (modelId.startsWith('claude-')) {
      expect(model.doStreamCalls[0].prompt[0]).toMatchObject({
        providerOptions: { anthropic: { cacheControl: { type: 'ephemeral' } } },
      });
    } else {
      expect(model.doStreamCalls[0].prompt[0]).not.toHaveProperty('providerOptions');
    }
  });

  it.each([['claude-sonnet-4-6'], ['claude-haiku-4-5'], ['gpt-5.5'], ['o3-mini']])(
    'coerces stale stored model id %s to the Claude 5 default',
    async (staleModelId) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const model = new MockLanguageModelV4({ doStream: textStep() });
      installModel(model);

      const result = await sendChat(staleModelId);

      expect(result.errors).toEqual([]);
      expect(models.getModel).toHaveBeenCalledWith('claude-sonnet-5-6');
      expect(model.doStreamCalls[0].providerOptions).toEqual({
        anthropic: { thinking: { type: 'adaptive' }, effort: 'low', toolStreaming: false, ...compaction },
      });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining(staleModelId));
    }
  );

  it('resolves extraction / search expansion models before building tools', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    installModel(new MockLanguageModelV4({ doStream: textStep() }));

    await sendChat('claude-opus-5-5', false, { extractionModel: 'gpt-5.4', searchExpansionModel: 'claude-haiku-4-5' });

    expect(toolRegistry.createTools).toHaveBeenCalledWith(expect.objectContaining({
      extractionModel: 'claude-opus-5-5',
      searchExpansionModel: 'claude-haiku-5-5',
    }));
  });

  it.each([
    ['claude-sonnet-5-5', false],
    ['gpt-6.1-sol', true],
  ] as const)('%s: reasoning parts reach the client only on the OpenAI path', async (modelId, expectReasoning) => {
    // Anthropic 路径下一轮会剥离全部 reasoning（Claude 5 preserved thinking），不存进 localStorage；
    // OpenAI 路径最近一轮的 reasoning item 要与正文配对回传
    const model = new MockLanguageModelV4({
      doStream: step([
        { type: 'reasoning-start', id: 'reasoning-1' },
        { type: 'reasoning-delta', id: 'reasoning-1', delta: '先查 London' },
        { type: 'reasoning-end', id: 'reasoning-1' },
        { type: 'text-start', id: 'text-1' },
        { type: 'text-delta', id: 'text-1', delta: '找到 2 件作品。' },
        { type: 'text-end', id: 'text-1' },
      ]),
    });
    installModel(model);

    const result = await sendChat(modelId);

    expect(result.errors).toEqual([]);
    expect(result.finalMessage?.parts.some(part => part.type === 'reasoning')).toBe(expectReasoning);
    expect(result.finalMessage?.parts).toContainEqual({ type: 'text', text: '找到 2 件作品。', state: 'done' });
  });

  it('marks the server-side compaction summary so the chat UI can hide it (real Anthropic SSE)', async () => {
    // MessageBubble 靠 providerMetadata.anthropic.type === 'compaction' 隐藏摘要；升级 SDK 后标记变了要在这里发现
    const events = [
      {
        type: 'message_start',
        message: {
          id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-sonnet-5-6', content: [],
          stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 },
        },
      },
      { type: 'content_block_start', index: 0, content_block: { type: 'compaction', content: null } },
      { type: 'content_block_delta', index: 0, delta: { type: 'compaction_delta', content: 'SUMMARY OF EARLIER TURNS' } },
      { type: 'content_block_stop', index: 0 },
      { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: '找到 2 件作品。' } },
      { type: 'content_block_stop', index: 1 },
      { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } },
      { type: 'message_stop' },
    ];
    const body = events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join('');
    const anthropic = createAnthropic({
      apiKey: 'test-key',
      fetch: async () => new Response(body, { headers: { 'content-type': 'text/event-stream' } }),
    });
    vi.spyOn(models, 'getModel').mockReturnValue(anthropic('claude-sonnet-5-6'));
    vi.spyOn(toolRegistry, 'createTools').mockReturnValue({} as ReturnType<typeof toolRegistry.createTools>);

    const result = await sendChat('claude-sonnet-5-6');

    expect(result.errors).toEqual([]);
    expect(result.finalMessage?.parts.filter((part) => part.type === 'text')).toEqual([
      {
        type: 'text',
        text: 'SUMMARY OF EARLIER TURNS',
        providerMetadata: { anthropic: { type: 'compaction' } },
        state: 'done',
      },
      { type: 'text', text: '找到 2 件作品。', state: 'done' },
    ]);
  });

  it('executes search, streams the confirmation card, and stops before another model step', async () => {
    const search = vi.fn(async () => ({ editions: [{ id: 'edition-1' }] }));
    const confirmation = vi.fn(async () => ({ editionId: 'edition-1', requiresConfirmation: true }));
    const executeUpdate = vi.fn(async () => ({ success: true }));
    const model = new MockLanguageModelV4({
      doStream: [
        toolStep('search_editions', 'search-1', { location: 'London' }),
        toolStep('generate_update_confirmation', 'confirm-1', { editionId: 'edition-1' }),
        toolStep('execute_edition_update', 'update-1', { editionId: 'edition-1' }),
      ],
    });
    installModel(model, {
      search_editions: tool({ inputSchema: z.object({ location: z.string() }), execute: search }),
      generate_update_confirmation: tool({ inputSchema: z.object({ editionId: z.string() }), execute: confirmation }),
      execute_edition_update: tool({ inputSchema: z.object({ editionId: z.string() }), execute: executeUpdate }),
    });

    const result = await sendChat('gpt-6.1-sol');

    expect(result.errors).toEqual([]);
    expect(search).toHaveBeenCalledOnce();
    expect(search).toHaveBeenCalledWith({ location: 'London' }, expect.any(Object));
    expect(confirmation).toHaveBeenCalledOnce();
    expect(executeUpdate).not.toHaveBeenCalled();
    expect(model.doStreamCalls).toHaveLength(2);
    expect(model.doStreamCalls[1].prompt).toEqual(expect.arrayContaining([expect.objectContaining({ role: 'tool' })]));
    expect(result.finalMessage?.parts).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'tool-search_editions', state: 'output-available', output: { editions: [{ id: 'edition-1' }] } }),
      expect.objectContaining({ type: 'tool-generate_update_confirmation', state: 'output-available', output: { editionId: 'edition-1', requiresConfirmation: true } }),
    ]));
  });

  it('caps a tool loop at eight model calls', async () => {
    let count = 0;
    const model = new MockLanguageModelV4({ doStream: async () => toolStep('search_editions', `search-${++count}`, {}) });
    installModel(model, {
      search_editions: tool({ inputSchema: z.object({}), execute: async () => ({ editions: [] }) }),
    });

    const result = await sendChat('claude-sonnet-5-5');

    expect(result.errors).toEqual([]);
    expect(model.doStreamCalls).toHaveLength(8);
    expect(result.finalMessage?.parts.filter(part => part.type === 'tool-search_editions')).toHaveLength(8);
  });

  it('forwards streamed provider errors to the client instead of leaving a pending response', async () => {
    const model = new MockLanguageModelV4({
      doStream: step([{ type: 'error', error: new Error('Model temporarily unavailable') }]),
    });
    installModel(model);

    const result = await sendChat('gpt-6.1-sol');

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toBeInstanceOf(Error);
    expect((result.errors[0] as Error).message).toBe('Model temporarily unavailable');
  });
});
