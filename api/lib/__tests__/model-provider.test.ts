import { describe, it, expect } from 'vitest';
import { anthropicModelCapabilities } from '@ai-sdk/anthropic';
import { openaiModelCapabilities } from '@ai-sdk/openai';
import {
  supportsCompactBeta,
  getProviderName,
  getReasoningProviderOptions,
  DEFAULT_MODEL,
  DEFAULT_EXPANSION_MODEL,
} from '../model-provider';

/**
 * 守护测试：`compact_20260112` 模型白名单 —— 任何对该 list 的修改都必须经过这里。
 *
 * 历史背景：v1.x 实证，`contextManagement.compact_20260112` 是 Anthropic beta，只有
 * 部分模型支持。给不支持的模型（当年是 Haiku 4.5 / Sonnet 4.5）发会被服务端拒，
 * 错误以 "Conversation too long" 形式上抛 —— 即使历史为空也失败。
 *
 * 修复后用 supportsCompactBeta(modelId) 显式判断。这组测试**钉死**白名单内容，
 * 防止以后改成 startsWith / 模糊匹配。
 *
 * 维护说明：白名单只列允许使用的模型（v1.10.2 起是 Claude 5.1 代及之后）。Anthropic
 * 发布新版本时查 compaction 文档确认支持后再扩 list；"NOT supported" 用例也要同步更新。
 */
describe('supportsCompactBeta — model whitelist', () => {
  it.each([
    'claude-fable-5-1',
    'claude-fable-5-2',
    'claude-mythos-5-1',
    'claude-opus-5-5',
    'claude-opus-5-6',
    'claude-sonnet-5-5',
    'claude-sonnet-5-6',
    'claude-haiku-5-5',
  ])('%s supported', (modelId) => {
    expect(supportsCompactBeta(modelId)).toBe(true);
  });

  it('4 系列与 mythos-preview 已移出白名单（不再允许使用）', () => {
    expect(supportsCompactBeta('claude-sonnet-4-6')).toBe(false);
    expect(supportsCompactBeta('claude-opus-4-7')).toBe(false);
    expect(supportsCompactBeta('claude-haiku-4-5')).toBe(false);
    expect(supportsCompactBeta('claude-mythos-preview')).toBe(false);
  });

  it('5.0 代已移出白名单（v1.10.2 起不再允许使用）', () => {
    for (const modelId of ['claude-sonnet-5', 'claude-opus-5', 'claude-fable-5', 'claude-mythos-5']) {
      expect(supportsCompactBeta(modelId)).toBe(false);
    }
  });

  it('claude-mythos-5-2 暂不在白名单（文档点名了，但账号不可用、smoke:live 测不到，先走客户端截断）', () => {
    expect(supportsCompactBeta('claude-mythos-5-2')).toBe(false);
  });

  it('GPT 模型 NOT supported（compact 是 Anthropic 特性）', () => {
    expect(supportsCompactBeta('gpt-6.1-sol')).toBe(false);
    expect(supportsCompactBeta('gpt-6-astra')).toBe(false);
  });

  it('未知 / 空 modelId NOT supported（防御默认，不靠前缀推断）', () => {
    expect(supportsCompactBeta('')).toBe(false);
    expect(supportsCompactBeta('claude-sonnet-5-7')).toBe(false);
    expect(supportsCompactBeta('claude-opus-5-6-20261201')).toBe(false);
    expect(supportsCompactBeta('claude-future-9-9')).toBe(false);
    expect(supportsCompactBeta('claude-')).toBe(false);
  });

  it('默认主模型 DEFAULT_MODEL 必须支持 compact（否则 contextManagement 注入会拒）', () => {
    expect(supportsCompactBeta(DEFAULT_MODEL)).toBe(true);
  });

  it('默认翻译模型 DEFAULT_EXPANSION_MODEL 也在白名单内（Haiku 5.5；search-utils 本身不注入 compact）', () => {
    expect(supportsCompactBeta(DEFAULT_EXPANSION_MODEL)).toBe(true);
  });
});

/**
 * 守护测试：本项目对模型能力的两个假设，与 AI SDK 自带的模型目录对照。
 *
 * - getReasoningProviderOptions 不按模型分支，前提是所有允许的模型都接受 effort low / high
 * - COMPACT_SUPPORTED_MODELS 里的模型必须支持 compaction
 *
 * 目录是 SDK 对各家文档的整理，不发任何请求。升级 AI SDK 后这里变红，说明上游对某个模型的
 * 认定变了：先查官方文档，再决定改白名单还是改测试。目录不认识的模型（如 Mythos）查不到，不在此列；
 * claude-opus-5-6 / claude-sonnet-5-6 从 @ai-sdk/anthropic 4.0.127 起进目录，SDK 升上去后加进下面的列表。
 */
describe('AI SDK 模型目录与本项目的假设一致', () => {
  it.each(['claude-fable-5-1', 'claude-fable-5-2', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'])(
    '%s：支持 compaction 与 adaptive thinking，接受 effort low / high',
    (modelId) => {
      const capabilities = anthropicModelCapabilities(modelId)?.endpoints.messages.capabilities;
      expect(capabilities, `${modelId} 不在 @ai-sdk/anthropic 的目录里`).toBeDefined();
      expect(capabilities?.compaction).toBe(true);
      expect(capabilities?.reasoning.adaptive).toBe(true);
      expect(capabilities?.reasoning.efforts).toEqual(expect.arrayContaining(['low', 'high']));
      expect(supportsCompactBeta(modelId)).toBe(true);
    }
  );

  it('目录认定不支持 compaction 的模型（Haiku 4.5）不在白名单里', () => {
    expect(anthropicModelCapabilities('claude-haiku-4-5')?.endpoints.messages.capabilities.compaction).toBe(false);
    expect(supportsCompactBeta('claude-haiku-4-5')).toBe(false);
  });

  it.each([
    'gpt-6-astra',
    'gpt-6-sol',
    'gpt-6-luna',
    'gpt-6.1-sol',
    'gpt-6.1-terra',
    'gpt-6.2-astra',
    'gpt-6.2-sol',
    'gpt-6.3-astra',
  ])('%s：Responses API 上接受 reasoning effort low / high，可与工具同用', (modelId) => {
    const capabilities = openaiModelCapabilities(modelId)?.endpoints.responses?.capabilities;
    expect(capabilities, `${modelId} 不在 @ai-sdk/openai 的目录里`).toBeDefined();
    expect(capabilities?.reasoning.efforts).toEqual(expect.arrayContaining(['low', 'high']));
    expect(capabilities?.tools.withReasoning).toBe(true);
  });

  it("不是每个 gpt-6 模型都接受 'none'，所以 getReasoningProviderOptions 永远不发它", () => {
    const acceptsNone = (modelId: string) =>
      openaiModelCapabilities(modelId)?.endpoints.responses?.capabilities.reasoning.efforts?.includes('none');
    expect(acceptsNone('gpt-6-astra')).toBe(false);
    expect(acceptsNone('gpt-6.1-sol')).toBe(false);
    expect(acceptsNone('gpt-6.1-terra')).toBe(true);
    for (const level of ['low', 'high'] as const) {
      expect(getReasoningProviderOptions('openai', level).openai?.reasoningEffort).toBe(level);
    }
  });
});

describe('getProviderName — provider 推断', () => {
  it('claude-* → anthropic', () => {
    expect(getProviderName('claude-sonnet-5-5')).toBe('anthropic');
    expect(getProviderName('claude-haiku-5-5')).toBe('anthropic');
  });

  it('gpt-* → openai', () => {
    expect(getProviderName('gpt-6-astra')).toBe('openai');
    expect(getProviderName('gpt-6.1-sol')).toBe('openai');
  });

  it('未知前缀 fallback anthropic（与 getModel 保持一致）', () => {
    expect(getProviderName('unknown-model')).toBe('anthropic');
  });

  it('空 modelId → anthropic（DEFAULT_MODEL 的 provider）', () => {
    expect(getProviderName('')).toBe('anthropic');
  });
});

describe('getReasoningProviderOptions — 推理强度', () => {
  it.each([
    ['anthropic', 'low', { anthropic: { thinking: { type: 'adaptive' }, effort: 'low' } }],
    ['anthropic', 'high', { anthropic: { thinking: { type: 'adaptive' }, effort: 'high' } }],
    ['openai', 'low', { openai: { reasoningEffort: 'low', reasoningSummary: null } }],
    ['openai', 'high', { openai: { reasoningEffort: 'high', reasoningSummary: null } }],
  ] as const)('%s %s', (provider, level, expected) => {
    expect(getReasoningProviderOptions(provider, level)).toEqual(expected);
  });
});
