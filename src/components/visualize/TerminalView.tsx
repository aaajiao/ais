import { useMemo, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useElementSize } from '@/hooks/useElementSize';
import { useHistoryState } from '@/hooks/useHistoryState';
import { useIsShort } from '@/hooks/useMediaQuery';
import type {
  VizArtwork,
  VizEdition,
  VizLocation,
} from '@/hooks/queries/useVisualizationData';
import { cn } from '@/lib/utils';
import {
  buildRows,
  columnsOf,
  computeStats,
  fitColumns,
  fitRecord,
  groupRows,
  layoutTerminal,
  rowCells,
  TERMINAL_HEADER,
  type GroupBy,
  type TerminalColumn,
  type TerminalRow,
} from './terminalUtils';
import { ViewDescription, ViewHeader } from './ViewHeader';

export interface TerminalViewProps {
  artworks: VizArtwork[];
  editions: VizEdition[];
  locations: VizLocation[];
  fetchedAt: string;
  /** 跨视图选中的 artwork id；该作品的行加底色 + 左侧竖线 */
  selectedArtworkId?: string | null;
  /** 跨视图同步的回调。Terminal 目前只接收选中、不发起，保留以统一四个 view 的签名 */
  onArtworkSelect?: (artworkId: string | null) => void;
}

const DASH = '─';

const GROUP_BY_OPTIONS: GroupBy[] = ['none', 'status', 'year', 'location'];

export default function TerminalView({
  artworks,
  editions,
  locations,
  fetchedAt,
  selectedArtworkId = null,
}: TerminalViewProps) {
  const { t } = useTranslation('visualize');
  const { t: tStatus } = useTranslation('status');
  const navigate = useNavigate();
  const isShort = useIsShort();
  // 不进 URL（临时偏好，刷新即丢），但点进版本再返回时要还在
  const [groupBy, setGroupBy] = useHistoryState<GroupBy>('terminal.groupBy', 'none');

  const rows = useMemo(
    () => buildRows(artworks, editions, locations),
    [artworks, editions, locations]
  );
  const groups = useMemo(() => groupRows(rows, groupBy), [rows, groupBy]);
  const stats = useMemo(
    () => computeStats(rows, artworks.length),
    [rows, artworks.length]
  );

  // ─── 排版：容器放得下几个等宽字符 ─────────────────────────────────────────
  // 量的是外框，不能量 <pre> 自己：横向滚动时 <pre> 会被内容撑宽，量出来又"放得下"了，
  // 两种排版每一帧来回切
  const [areaRef, area] = useElementSize<HTMLDivElement>();
  // 100ch 宽的空元素，用来量实际字体的字宽（iOS 的 SF Mono 和别处不一样宽）
  const [rulerRef, ruler] = useElementSize<HTMLSpanElement>();
  const available =
    area.width > 0 && ruler.width > 0
      ? Math.floor((area.width / ruler.width) * 100)
      : null;
  const layout = useMemo(() => layoutTerminal(rows, available), [rows, available]);
  const isStacked = layout.lines.length > 1;

  // 表格占满容器时，把不够一个字符的零头摊进字距，右边距才和左边一样宽
  const fills = layout.width === available;
  const tracking = fills ? area.width / layout.width - ruler.width / 100 : 0;
  const tableWidth = fills ? undefined : `${layout.width}ch`;
  // Space Mono 没有 ─，浏览器拿别的字体顶替，宽度不一样。所以横线多写一些，再按表格的
  // 宽度裁掉，不能数字符。字距也要归零，否则一格一格断开
  const dashes = DASH.repeat(Math.ceil(layout.width * 1.3));
  const separator = (
    <span
      aria-hidden="true"
      className="block overflow-hidden tracking-normal text-muted-foreground select-none"
      style={{ width: tableWidth }}
    >
      {dashes}
    </span>
  );

  const fetchedAtFormatted = useMemo(() => {
    try {
      const d = new Date(fetchedAt);
      return d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
    } catch {
      return fetchedAt;
    }
  }, [fetchedAt]);
  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);

  // 一条记录。含汉字的格子装进固定宽度的盒子：汉字不是西文的整数倍宽，补空格会差几个像素，
  // 后面的列就歪了。其余的连成一整段文字：一格一个节点的话，上千行切换分组会慢一倍
  const renderRecord = (cells: Record<TerminalColumn, string>) => {
    const parts: ReactNode[] = [];
    let run = '';
    fitRecord(cells, layout).forEach((line, li) => {
      if (li > 0) run += '\n';
      line.forEach(({ text, width, wide }, ci) => {
        if (ci > 0) run += ' '.repeat(layout.gap);
        if (!wide) {
          run += text;
          return;
        }
        parts.push(
          run,
          <span
            key={`${li}-${ci}`}
            className={cn(
              'inline-block overflow-hidden align-top',
              layout.lines[li][ci].alignEnd && 'text-right'
            )}
            style={{ width: `calc(${width} * (1ch + ${tracking}px))` }}
          >
            {text}
          </span>
        );
        run = '';
      });
    });
    return [...parts, run];
  };

  // 组标题（ASCII box-drawing）。装饰字符 aria-hidden，否则会被读成
  // "line drawings light arc down and right"
  const renderGroupHeader = (key: string, count: number) => {
    // status 分组的 key 是 DB enum，走 status 翻译；year / location 是用户数据原样显示
    const groupLabel = t(`terminal.groupBy.${groupBy}`);
    const displayKey = groupBy === 'status' ? tStatus(key) : key;
    const suffix = ` (${count}) `;
    const label = fitColumns(
      `${groupLabel}: ${displayKey}`,
      layout.width - 4 - columnsOf(suffix)
    );
    // 横线填满标题和右上角之间的空隙。汉字不等于两个等宽字符，数字符是对不齐的。
    // 装饰字符不能选中，复制出来就是一行「状态: 已售 (12)」
    return (
      <span
        role="heading"
        aria-level={3}
        aria-label={`${groupLabel}: ${displayKey} (${count})`}
        className="flex text-muted-foreground"
        style={{ width: tableWidth }}
      >
        <span aria-hidden="true" className="shrink-0 tracking-normal select-none">{'╭─'}</span>
        <span aria-hidden="true" className="shrink-0">{` ${label}${suffix}`}</span>
        <span aria-hidden="true" className="w-0 grow overflow-hidden tracking-normal select-none">
          {dashes}
        </span>
        <span aria-hidden="true" className="shrink-0 tracking-normal select-none">╮</span>
      </span>
    );
  };

  const renderRow = (row: TerminalRow, key: string) => {
    const isSelected =
      selectedArtworkId !== null && row.artworkId === selectedArtworkId;
    // 列名 + 值拼成一句，读屏不必听整行字符流
    const ariaLabel = [
      row.year ? `${t('terminal.header.year')} ${row.year}` : null,
      row.type ? `${t('terminal.header.type')} ${row.type}` : null,
      row.inventoryNumber ? `${t('terminal.header.inv')} ${row.inventoryNumber}` : null,
      row.editionLabel ? `${t('terminal.header.edition')} ${row.editionLabel}` : null,
      `${t('terminal.header.status')} ${row.status}`,
      row.locationName ? `${t('terminal.header.location')} ${row.locationName}` : null,
      row.priceLabel ? `${t('terminal.header.price')} ${row.priceLabel}` : null,
    ]
      .filter(Boolean)
      .join(', ');
    // 防御：id 缺失的行不可点（DB 保证 NOT NULL）
    const isActivatable = !!row.id;
    const open = () => navigate(`/editions/${row.id}`);
    return (
      // span + role=button 而不是 <button>：后者自带的内边距 / 字体会破坏 <pre> 的等宽对齐
      <span
        key={key}
        data-testid={isSelected ? `terminal-selected-row-${row.id}` : undefined}
        data-selected={isSelected || undefined}
        {...(isActivatable && {
          role: 'button',
          tabIndex: 0,
          'aria-label': ariaLabel,
          onClick: open,
          onKeyDown: (e: React.KeyboardEvent<HTMLSpanElement>) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              open();
            }
          },
        })}
        className={cn(
          // 底色铺到边框，文字位置不变
          'block -mx-2 px-2 lg:-mx-4 lg:px-4',
          // 手机：两行一条 44px，一行一条 30px；相邻的行不再贴在一起
          isStacked ? 'max-lg:py-1.5' : 'max-lg:py-[7px]',
          isActivatable &&
            'cursor-pointer hover:bg-foreground/10 active:bg-foreground/10 focus-visible:bg-foreground/10 focus:outline-none focus-visible:outline-1 focus-visible:outline-foreground',
          isSelected && 'bg-foreground/10 shadow-[inset_2px_0_0_0_var(--foreground)]',
          row.status === 'sold' || row.status === 'gifted'
            ? 'text-foreground'
            : 'text-muted-foreground'
        )}
      >
        {renderRecord(rowCells(row))}
      </span>
    );
  };

  const chips = (
    <div
      role="group"
      aria-label={t('terminal.groupBy.label')}
      className={cn(
        'flex lg:flex-wrap items-center lg:gap-2 text-xs',
        // 切视图后这一行停在选项卡下面，正好和 iPhone Duo 角上的时间块同高
        isShort
          ? 'shrink-0'
          : 'max-lg:pl-[max(0px,calc(var(--clock-left)-1rem))] max-lg:pr-[max(0px,calc(var(--clock-right)-1rem))]'
      )}
    >
      <span className="hidden lg:inline text-muted-foreground uppercase tracking-wider">
        {t('terminal.groupBy.label')}
      </span>
      {GROUP_BY_OPTIONS.map((g) => (
        <button
          key={g}
          type="button"
          onClick={() => setGroupBy(g)}
          aria-pressed={groupBy === g}
          className={cn(
            // 手机上四个连成一排，44px 高
            'max-lg:flex-1 max-lg:min-h-11 max-lg:-ml-px max-lg:first-of-type:ml-0 px-2 lg:py-0.5 border font-mono whitespace-nowrap transition-colors',
            isShort && 'px-3',
            groupBy === g
              ? 'relative border-foreground text-foreground bg-foreground/10'
              : 'border-border text-muted-foreground hover:border-foreground/50 hover:text-foreground'
          )}
        >
          {t(`terminal.groupBy.${g}`)}
        </button>
      ))}
    </div>
  );

  return (
    <div className="space-y-3 lg:space-y-4">
      {/* 矮横屏：分组按钮并进标题行，省一行高度 */}
      <ViewHeader
        title={t('terminal.heading')}
        description={t('terminal.description')}
        aside={isShort && chips}
      />
      {!isShort && chips}

      {/* 放得下就不能有 overflow：overflow 容器会让吸顶的列名失效 */}
      <div className={cn('border border-border', layout.overflows && 'overflow-x-auto')}>
        {/* 宽度 = <pre> 去掉左右内边距之后能放字的宽度 */}
        <div ref={areaRef} className="mx-2 lg:mx-4" aria-hidden="true" />
        <pre
          className={cn(
            // 手机上各宽度同一个字号，折叠 / 展开时行高不变
            'relative font-mono text-[11px] leading-4 lg:text-xs lg:leading-relaxed bg-muted/10 p-2 lg:p-4',
            layout.overflows && 'w-max min-w-full'
          )}
          style={{ letterSpacing: tracking ? `${tracking}px` : undefined }}
        >
          <span
            ref={rulerRef}
            aria-hidden="true"
            className="absolute invisible top-0 left-0 h-0 w-[100ch] max-w-none"
          />
          <span className="text-muted-foreground font-bold">{'$ '}</span>
          <span className="font-bold">{t('terminal.manifesto')}</span>
          {'\n'}
          <span className="text-muted-foreground">
            {t('terminal.commentLine', { date: todayStr, count: stats.editionsTotal })}
          </span>
          {'\n\n'}

          {/* 列名吸顶。手机上贴着视图切换栏（45px）的下边 */}
          <span
            className={cn(
              'block bg-background -mx-2 px-2 lg:-mx-4 lg:px-4 pt-1',
              !layout.overflows && 'sticky top-[calc(var(--spacing-sticky-top)+45px)] lg:top-0 z-10'
            )}
          >
            <span className="text-foreground font-bold uppercase">
              {renderRecord(TERMINAL_HEADER)}
            </span>
            {separator}
          </span>

          {groups.map((group, gi) => (
            <span key={group.key || `group-${gi}`}>
              {groupBy !== 'none' && (
                <>
                  {'\n'}
                  {renderGroupHeader(group.key, group.rows.length)}
                </>
              )}
              {group.rows.map((row, ri) => renderRow(row, row.id || `${group.key}-${ri}`))}
            </span>
          ))}

          {'\n'}
          {separator}
          {'\n'}
          <span className="text-muted-foreground font-bold">{'$ '}</span>
          <span className="font-bold">{t('terminal.statPrompt')}</span>
          {'\n'}
          <span className="text-muted-foreground">
            {[
              t('terminal.stat.artworks', {
                withEditions: stats.artworksWithEditions,
                total: stats.artworksTotal,
              }),
              t('terminal.stat.editions', { count: stats.editionsTotal }),
              stats.marketsLine === '─'
                ? t('terminal.stat.marketsEmpty')
                : t('terminal.stat.markets', { line: stats.marketsLine }),
              t('terminal.stat.fetched', { time: fetchedAtFormatted }),
            ].join('\n')}
          </span>
          {'\n'}
          <span className="text-muted-foreground font-bold">{'$ _'}</span>
        </pre>
      </div>

      <ViewDescription>{t('terminal.description')}</ViewDescription>
    </div>
  );
}
