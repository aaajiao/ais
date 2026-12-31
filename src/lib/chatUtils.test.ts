import { describe, it, expect, vi } from 'vitest';
import type { TFunction } from 'i18next';
import en from '@/locales/en/common.json';
import zh from '@/locales/zh/common.json';
import { formatDateLabel, isSameDay, getTodayDateKey, groupMessagesByDate } from './chatUtils';
import type { UIMessage } from 'ai';

const translate = (common: Record<string, unknown>) =>
  ((key: string, options?: { count?: number }) =>
    String(common[key]).replace('{{count}}', String(options?.count))) as unknown as TFunction<'common'>;

describe('formatDateLabel', () => {
  const now = new Date('2024-06-15T10:00:00');

  it.each([
    ['今天', '2024-06-15T08:00:00', '今天', 'Today'],
    ['昨天', '2024-06-14T20:00:00', '昨天', 'Yesterday'],
    ['2 到 6 天前', '2024-06-12T10:00:00', '3天前', '3 days ago'],
    ['前天晚上，还不满 48 小时', '2024-06-13T23:00:00', '2天前', '2 days ago'],
    ['7 天以上写日期', '2024-06-01T10:00:00', '6月1日', 'Jun 1'],
    ['去年', '2023-12-20T10:00:00', '12月20日', 'Dec 20'],
  ])('%s：跟着界面语言', (_name, date, chinese, english) => {
    expect(formatDateLabel(new Date(date), translate(zh), 'zh', now)).toBe(chinese);
    expect(formatDateLabel(new Date(date), translate(en), 'en', now)).toBe(english);
  });

  it('不传 now 时按现在算', () => {
    expect(formatDateLabel(new Date(), translate(en), 'en')).toBe('Today');
  });
});

describe('isSameDay', () => {
  it('should return true for same day', () => {
    const d1 = new Date('2024-06-15T08:00:00');
    const d2 = new Date('2024-06-15T20:00:00');
    expect(isSameDay(d1, d2)).toBe(true);
  });

  it('should return false for different days', () => {
    const d1 = new Date('2024-06-15T10:00:00');
    const d2 = new Date('2024-06-16T10:00:00');
    expect(isSameDay(d1, d2)).toBe(false);
  });

  it('should return false for same day different months', () => {
    const d1 = new Date('2024-06-15T10:00:00');
    const d2 = new Date('2024-07-15T10:00:00');
    expect(isSameDay(d1, d2)).toBe(false);
  });

  it('should return false for same day different years', () => {
    const d1 = new Date('2023-06-15T10:00:00');
    const d2 = new Date('2024-06-15T10:00:00');
    expect(isSameDay(d1, d2)).toBe(false);
  });
});

describe('getTodayDateKey', () => {
  it('should return YYYY-MM-DD format', () => {
    const dateKey = getTodayDateKey();
    expect(dateKey).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('按用户所在时区算，不按 UTC：凌晨和深夜都还是今天', () => {
    vi.useFakeTimers();
    for (const time of ['2024-06-15T00:10:00', '2024-06-15T23:50:00']) {
      vi.setSystemTime(new Date(time));
      expect(getTodayDateKey()).toBe('2024-06-15');
    }
    vi.useRealTimers();
  });
});

describe('groupMessagesByDate', () => {
  it('should return empty array for empty input', () => {
    expect(groupMessagesByDate([])).toEqual([]);
  });

  it('should group messages by date', () => {
    // 使用今天中午 12 点，避免时区边界问题
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    const todayTimestamp = today.getTime();

    const messages: UIMessage[] = [
      {
        id: '1',
        role: 'user',
        parts: [],
        metadata: { createdAt: todayTimestamp },
      },
      {
        id: '2',
        role: 'assistant',
        parts: [],
        metadata: { createdAt: todayTimestamp + 1000 },
      },
    ];

    const groups = groupMessagesByDate(messages);
    expect(groups.length).toBe(1);
    expect(groups[0].messages.length).toBe(2);
    expect(groups[0].date).toBe(getTodayDateKey());
  });

  it('should sort groups by date (newest first)', () => {
    // 使用明确的日期来避免时区问题
    // 今天中午 12 点（本地时间）
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    const todayTimestamp = today.getTime();

    // 昨天中午 12 点（本地时间）
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayTimestamp = yesterday.getTime();

    const messages: UIMessage[] = [
      {
        id: '1',
        role: 'user',
        parts: [],
        metadata: { createdAt: yesterdayTimestamp },
      },
      {
        id: '2',
        role: 'user',
        parts: [],
        metadata: { createdAt: todayTimestamp },
      },
    ];

    const groups = groupMessagesByDate(messages);
    expect(groups.length).toBe(2);
    expect(groups[0].date).toBe(getTodayDateKey());
    expect(groups[1].date < groups[0].date).toBe(true);
  });

  it('should handle messages without metadata', () => {
    const messages: UIMessage[] = [
      {
        id: '1',
        role: 'user',
        parts: [],
      },
    ];

    const groups = groupMessagesByDate(messages);
    expect(groups.length).toBe(1);
    expect(groups[0].messages.length).toBe(1);
  });
});
