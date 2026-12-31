import type { UIMessage } from 'ai';
import type { TFunction } from 'i18next';

/**
 * 消息分组结构
 */
export interface MessageGroup {
  date: string;           // 'YYYY-MM-DD'
  messages: UIMessage[];
}

/**
 * 是否为 Anthropic 服务端 compaction 的摘要。
 *
 * compaction 触发时，SDK 把摘要作为带 `anthropic.type === 'compaction'` 标记的 text part 流回来，
 * 排在回答前面。它只用于下一轮替代被压缩的历史（回传规则见 api/lib/message-utils.ts），
 * 所以界面上不显示，但必须留在 message.parts 和 localStorage 里，不能删。
 */
export function isCompactionSummary(part: UIMessage['parts'][number]): boolean {
  return part.type === 'text' && part.providerMetadata?.anthropic?.type === 'compaction';
}

/** 这一天在用户所在时区的日期，'YYYY-MM-DD' */
function toDateKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * 按日期分组消息
 * 参考 HistoryTimeline 的 getDateKey 逻辑
 */
export function groupMessagesByDate(messages: UIMessage[]): MessageGroup[] {
  if (messages.length === 0) return [];

  const groups = new Map<string, UIMessage[]>();

  messages.forEach((msg, index) => {
    // 使用消息元数据中的时间戳，或根据索引估算
    const metadata = msg.metadata as { createdAt?: number } | undefined;
    const timestamp = metadata?.createdAt
      || Date.now() - (messages.length - index) * 60000;
    const dateKey = toDateKey(new Date(timestamp));

    if (!groups.has(dateKey)) {
      groups.set(dateKey, []);
    }
    groups.get(dateKey)!.push(msg);
  });

  // 转换为数组并排序（最新日期在前）
  return Array.from(groups.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, msgs]) => ({
      date,
      messages: msgs,
    }));
}

/**
 * 格式化日期显示：今天 / 昨天 / 3天前 / 1月20日，跟着界面语言
 * @param t `common` 命名空间的翻译函数
 */
export function formatDateLabel(
  date: Date,
  t: TFunction<'common'>,
  language: string,
  now: Date = new Date()
): string {
  // 按日历上隔了几天算，不按满 24 小时算。换夏令时那天只有 23 小时，所以取整
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(date)) / (1000 * 60 * 60 * 24));

  if (days === 0) return t('today');
  if (days === 1) return t('yesterday');
  if (days > 1 && days < 7) return t('daysAgo', { count: days });

  return date.toLocaleDateString(language === 'zh' ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric' });
}

/**
 * 判断两个日期是否是同一天
 */
export function isSameDay(d1: Date, d2: Date): boolean {
  return d1.toLocaleDateString('zh-CN') === d2.toLocaleDateString('zh-CN');
}

/**
 * 获取今天的日期字符串 (YYYY-MM-DD)
 */
export function getTodayDateKey(): string {
  return toDateKey(new Date());
}
