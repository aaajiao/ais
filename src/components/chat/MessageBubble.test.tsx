import { screen } from '@testing-library/react';
import type { UIMessage } from 'ai';
import { describe, expect, it } from 'vitest';
import { renderWithClient } from '@/test/test-utils';
import MessageBubble from './MessageBubble';

const step: UIMessage['parts'][number] = { type: 'step-start' };
const summary: UIMessage['parts'][number] = {
  type: 'text',
  text: '<summary>之前讨论了 Guard 的版本</summary>',
  providerMetadata: { anthropic: { type: 'compaction' } },
  state: 'done',
};

function assistant(...parts: UIMessage['parts']): UIMessage {
  return { id: 'a1', role: 'assistant', parts };
}

describe('MessageBubble：服务端 compaction 摘要', () => {
  it('只显示回答，不显示排在前面的摘要', () => {
    const message = assistant(step, summary, { type: 'text', text: 'Guard 有 **3** 个版本。', state: 'done' });
    const { container } = renderWithClient(<MessageBubble message={message} />);

    expect(container).toHaveTextContent('Guard 有 3 个版本。');
    expect(container).not.toHaveTextContent('之前讨论了');
    // 摘要要随下一轮请求回传，隐藏不能改动消息本身
    expect(message.parts).toContain(summary);
  });

  it('工具结果照常显示', () => {
    renderWithClient(
      <MessageBubble
        message={assistant(step, summary, {
          type: 'tool-execute_edition_update',
          toolCallId: 'update-1',
          state: 'output-available',
          input: {},
          output: { success: true, message: '已更新' },
        })}
      />
    );

    expect(screen.getByText('已更新')).toBeInTheDocument();
    expect(screen.queryByText(/之前讨论了/)).not.toBeInTheDocument();
  });

  it('摘要生成期间还没有回答时，不显示空气泡', () => {
    const { container } = renderWithClient(<MessageBubble message={assistant(step, summary)} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('带其他 Anthropic 元数据的普通文字不受影响', () => {
    renderWithClient(
      <MessageBubble
        message={assistant({ type: 'text', text: '普通回答', providerMetadata: { anthropic: { signature: 'x' } } })}
      />
    );
    expect(screen.getByText('普通回答')).toBeInTheDocument();
  });
});
