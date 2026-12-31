import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Pin, X } from 'lucide-react';
import type { VizArtwork, VizEdition } from '@/hooks/queries/useVisualizationData';
import type { ArtistCenterNode } from './diasporaUtils';
import type { ActiveNode } from './diasporaNodes';
import { artistSummary } from './artistSummary';
import { DockRow } from './InfoDock';

export interface DiasporaInfoProps {
  active: ActiveNode;
  isPinned: boolean;
  isCompact: boolean;
  editions: VizEdition[];
  artworkMap: ReadonlyMap<string, VizArtwork>;
  onUnpin: () => void;
}

export function DiasporaInfo({
  active,
  isPinned,
  isCompact,
  editions,
  artworkMap,
  onUnpin,
}: DiasporaInfoProps) {
  const { t } = useTranslation('visualize');
  const { t: tStatus } = useTranslation('status');
  const navigate = useNavigate();

  const titleOf = (artworkId: string) => {
    const a = artworkMap.get(artworkId);
    return a?.title_en || a?.title_cn || null;
  };

  const editionIds =
    active.kind === 'artist'
      ? active.node.heldEditionIds
      : active.kind === 'location' || active.kind === 'named_private'
        ? active.node.editionIds
        : [];
  const items = isPinned
    ? editions
        .filter((e) => editionIds.includes(e.id))
        .map((edition) => ({
          edition,
          title: titleOf(edition.artwork_id),
          displayId:
            edition.inventory_number ??
            `${edition.id.slice(0, 8)}${t('diaspora.pin.noInventory')}`,
        }))
    : [];

  // ── 标题 + 一行说明，四种状态共用 ──
  let heading: string;
  let detail: string;
  /** 打开这个节点对应的页面 */
  let open: { to: string; label: string; aria: string; testId?: string } | null = null;
  switch (active.kind) {
    case 'artist':
      heading = t('diaspora.constellation.centerLabel');
      detail = !isPinned
        ? t('diaspora.constellation.aria.artistAction')
        : isCompact
          ? artistSummary(active.node, t)
          : '';
      break;
    case 'location': {
      const { node } = active;
      heading = node.name;
      detail = [t(`diaspora.legend.${node.type}`), node.city, node.country]
        .filter(Boolean)
        .join(' · ');
      open = {
        to: `/editions?locationId=${node.id}`,
        label: t('diaspora.pin.openAll', { count: node.editionCount }),
        aria: t('diaspora.pin.viewAllAria'),
      };
      break;
    }
    case 'named_private': {
      const { node } = active;
      heading = node.name;
      detail = t('diaspora.legend.namedPrivateBadge');
      open = {
        to: `/editions?buyerName=${encodeURIComponent(node.name)}`,
        label: t('diaspora.pin.openAll', { count: node.editionCount }),
        aria: t('diaspora.pin.viewAllBuyerAria', { name: node.name }),
        testId: 'diaspora-pin-view-all-buyer',
      };
      break;
    }
    case 'ghost': {
      const { node } = active;
      heading = node.title ?? node.inventoryNumber ?? '—';
      detail = [node.inventoryNumber, tStatus(node.status), t('diaspora.tooltip.untracked')]
        .filter(Boolean)
        .join(' · ');
      const label = t('diaspora.pin.openGhost');
      open = { to: `/editions/${node.editionId}`, label, aria: label };
      break;
    }
    case 'anonymous': {
      const { node } = active;
      heading = titleOf(node.artworkId) ?? t('diaspora.legend.anonymous');
      detail = node.sale_date
        ? t('diaspora.tooltip.anonymousWithDate', { date: node.sale_date })
        : t('diaspora.tooltip.anonymousNoDate');
      const label = t('diaspora.pin.openAnonymous');
      open = { to: `/editions/${node.editionId}`, label, aria: label };
      break;
    }
  }

  if (!isPinned) {
    // ── 鼠标指着 ──
    const count =
      active.kind === 'location'
        ? t('diaspora.tooltip.editions', { count: active.node.editionCount })
        : active.kind === 'named_private'
          ? t('diaspora.constellation.tooltip.namedPrivate', {
              name: active.node.name,
              count: active.node.editionCount,
            })
          : null;
    const ClickIcon =
      active.kind === 'ghost' || active.kind === 'anonymous' ? ArrowRight : Pin;
    return (
      <div className="relative pr-6">
        {/* 图钉 = 点了会钉住；空心圆和匿名点一点就打开版本页，用箭头 */}
        <ClickIcon
          className="absolute top-0 right-0 w-3 h-3 text-muted-foreground opacity-60"
          aria-hidden="true"
        />
        <div className="font-bold">{heading}</div>
        {count && <div className="text-muted-foreground">{count}</div>}
        <div className="text-muted-foreground">{detail}</div>
      </div>
    );
  }

  if (isCompact) {
    // ── 手机：标题 + 整行可点的列表，关闭按钮由 InfoDock 提供 ──
    return (
      <div data-testid={active.kind === 'artist' ? 'diaspora-pin-artist' : undefined}>
        <div className="font-bold break-words">{heading}</div>
        {detail && <div className="text-muted-foreground pb-1">{detail}</div>}
        {/* 只有一个版本时，下面那一行就是它，不用再多一行"查看全部" */}
        {open && items.length !== 1 && (
          <DockRow
            title={open.label}
            ariaLabel={open.aria}
            testId={open.testId}
            onClick={() => navigate(open.to)}
          />
        )}
        {active.kind === 'artist' &&
          active.node.studios.map((studio) => (
            <DockRow
              key={studio.id}
              testId={`diaspora-pin-studio-${studio.id}`}
              ariaLabel={t('diaspora.pin.viewStudioAria', { name: studio.name })}
              title={studioRow(studio, t)}
              onClick={() => navigate(`/editions?locationId=${studio.id}`)}
            />
          ))}
        {items.map(({ edition, title, displayId }) => (
          <DockRow
            key={edition.id}
            title={title ?? displayId}
            detail={[title ? displayId : null, tStatus(edition.status)]
              .filter(Boolean)
              .join(' · ')}
            onClick={() => navigate(`/editions/${edition.id}`)}
          />
        ))}
      </div>
    );
  }

  // ── 电脑：钉住的卡片 ──
  const chips = items.length > 0 && (
    <div className="space-y-1.5">
      <div className="text-muted-foreground">
        {t(
          active.kind === 'artist'
            ? 'diaspora.pin.heldEditions'
            : 'diaspora.pin.editionsAt',
          { count: items.length }
        )}
        :
      </div>
      <div className="flex flex-wrap gap-1.5">
        {items.map(({ edition, displayId }) => (
          <button
            key={edition.id}
            type="button"
            title={tStatus(edition.status)}
            className="font-mono border border-border px-1.5 py-0.5 hover:bg-muted/50 hover:border-foreground transition-colors cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/editions/${edition.id}`);
            }}
          >
            {displayId}
          </button>
        ))}
      </div>
    </div>
  );

  let body: ReactNode;
  if (active.kind === 'artist') {
    const { studios } = active.node;
    body = (
      <div data-testid="diaspora-pin-artist" className="space-y-2">
        <div className="font-bold">{heading}</div>
        {studios.length > 0 ? (
          <div className="space-y-1">
            <div className="text-muted-foreground">
              {t('diaspora.pin.studios', { count: studios.length })}:
            </div>
            <ul className="space-y-1">
              {studios.map((studio) => (
                <li key={studio.id}>
                  <button
                    type="button"
                    data-testid={`diaspora-pin-studio-${studio.id}`}
                    aria-label={t('diaspora.pin.viewStudioAria', { name: studio.name })}
                    className="group inline-flex items-center gap-1.5 text-left hover:text-foreground transition-colors cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/editions?locationId=${studio.id}`);
                    }}
                  >
                    <span className="text-muted-foreground">·</span>
                    <span>{studioRow(studio, t)}</span>
                    <ArrowRight
                      className="w-3 h-3 text-muted-foreground/60 group-hover:text-foreground transition-colors"
                      aria-hidden="true"
                    />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="text-muted-foreground italic">
            {t('diaspora.pin.noStudios')}
          </div>
        )}
        {chips}
      </div>
    );
  } else {
    body = (
      <>
        <div>
          <span className="font-bold">{heading}</span>
          <span className="text-muted-foreground ml-2">{detail}</span>
        </div>
        {chips}
        {open && (
          <div className="flex justify-end">
            <button
              type="button"
              data-testid={open.testId}
              aria-label={open.aria}
              title={open.label}
              className="p-2 -m-2 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                navigate(open.to);
              }}
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="relative space-y-2 pr-8">
      <button
        type="button"
        aria-label={t('diaspora.pin.unpinAria')}
        className="absolute -top-2 -right-2 p-2 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
        onClick={(e) => {
          e.stopPropagation();
          onUnpin();
        }}
      >
        <X className="w-3 h-3" />
      </button>
      {body}
    </div>
  );
}

function studioRow(
  studio: ArtistCenterNode['studios'][number],
  t: TFunction<'visualize'>
): string {
  const vars = { name: studio.name, city: studio.city, count: studio.heldEditionCount };
  return studio.city
    ? t('diaspora.pin.studioRowWithCity', vars)
    : t('diaspora.pin.studioRow', vars);
}
