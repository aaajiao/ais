/**
 * 新对话发出第一句、回答还没写完时，顶部栏（开始时间和「清除」）就要在：
 * iPhone Duo 全屏时，消息列表按「顶部栏 + 工具栏 + 日期标题」的高度让开系统的时间块，少一行第一句话就被盖住。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { screen } from '@testing-library/react';
import { renderWithClient } from '@/test/test-utils';

const chat = vi.hoisted(() => ({ messages: [] as unknown[], status: 'ready' }));

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@ai-sdk/react', () => ({
  useChat: () => ({ ...chat, sendMessage: vi.fn(), setMessages: vi.fn(), regenerate: vi.fn() }),
}));
vi.mock('@/contexts/useAuthContext', () => ({
  useAuthContext: () => ({ session: { access_token: 'test' }, loading: false }),
}));
vi.mock('@/hooks/queries/useProfile', () => ({ useProfile: () => ({ artistName: 'Test' }) }));

import Chat from '../Chat';

const open = () => renderWithClient(<MemoryRouter><Chat /></MemoryRouter>);
const clearButton = () => document.querySelector('.lucide-trash-2')?.closest('button') ?? null;

describe('对话页：第一句', () => {
  beforeEach(() => localStorage.clear());

  it('还没有消息：没有顶部栏', () => {
    Object.assign(chat, { messages: [], status: 'ready' });
    open();
    expect(clearButton()).toBeNull();
  });

  it('第一句刚发出、还没有存过：顶部栏已经在，时间是现在', () => {
    Object.assign(chat, {
      messages: [{ id: '1', role: 'user', parts: [{ type: 'text', text: 'london 有什么作品' }] }],
      status: 'submitted',
    });
    open();
    expect(localStorage.getItem('chat-history')).toBeNull();
    const bar = clearButton()!.parentElement!;
    expect(bar.className).toContain('min-h-[var(--safe-area-top)]');
    expect(bar.textContent).toMatch(/\d{2}/);
    expect(screen.getByText(/chatHistory\.collapseAll|折叠|Collapse/)).toBeInTheDocument();
  });
});
