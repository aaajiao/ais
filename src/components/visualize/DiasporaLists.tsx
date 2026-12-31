import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react';
import type { VizArtwork } from '@/hooks/queries/useVisualizationData';
import type { ConstellationData, GhostEdition } from './diasporaUtils';
import { DockRow } from './InfoDock';

interface ListRow {
  id: string;
  title: string;
  detail: string;
  to: string;
}

export interface DiasporaListsProps {
  constellation: ConstellationData;
  ghosts: GhostEdition[];
  artworkMap: ReadonlyMap<string, VizArtwork>;
}

/**
 * 手机上图下面的清单：图里的每一个点都能在这里按名字找到，不用缩放去瞄。
 * 默认收起，每行直接打开对应页面。
 */
export function DiasporaLists({
  constellation,
  ghosts,
  artworkMap,
}: DiasporaListsProps) {
  const { t } = useTranslation('visualize');
  const { t: tStatus } = useTranslation('status');
  const navigate = useNavigate();
  const join = (...parts: (string | null | undefined)[]) =>
    parts.filter(Boolean).join(' · ');

  const sections: { key: string; rows: ListRow[] }[] = [
    {
      key: 'institutions',
      rows: [...constellation.locations]
        .sort((a, b) => b.editionCount - a.editionCount)
        .map((n) => ({
          id: n.id,
          title: n.name,
          detail: join(
            t(`diaspora.legend.${n.type}`),
            n.city,
            t('diaspora.tooltip.editions', { count: n.editionCount })
          ),
          to: `/editions?locationId=${n.id}`,
        })),
    },
    {
      key: 'buyers',
      rows: [...constellation.namedPrivateBuyers]
        .sort((a, b) => b.editionCount - a.editionCount)
        .map((n) => ({
          id: n.id,
          title: n.name,
          detail: join(
            n.firstSaleDate,
            t('diaspora.tooltip.editions', { count: n.editionCount })
          ),
          to: `/editions?buyerName=${encodeURIComponent(n.name)}`,
        })),
    },
    {
      key: 'untracked',
      rows: ghosts.map((g) => ({
        id: g.editionId,
        title: g.title ?? g.inventoryNumber ?? '—',
        detail: join(g.inventoryNumber, tStatus(g.status)),
        to: `/editions/${g.editionId}`,
      })),
    },
    {
      key: 'anonymous',
      rows: constellation.anonymous.items.map((a) => {
        const artwork = artworkMap.get(a.artworkId);
        return {
          id: a.editionId,
          title: artwork?.title_en || artwork?.title_cn || '—',
          detail: a.sale_date
            ? t('diaspora.tooltip.anonymousWithDate', { date: a.sale_date })
            : t('diaspora.tooltip.anonymousNoDate'),
          to: `/editions/${a.editionId}`,
        };
      }),
    },
  ];

  return (
    <div className="border-t border-border text-xs font-mono">
      {sections
        .filter((s) => s.rows.length > 0)
        .map((s) => (
          <details key={s.key} className="group/list border-b border-border">
            <summary className="flex items-center gap-2 min-h-11 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
              <ChevronRight
                className="w-4 h-4 shrink-0 text-muted-foreground transition-transform group-open/list:rotate-90"
                aria-hidden="true"
              />
              {t(`diaspora.list.${s.key}`, { count: s.rows.length })}
            </summary>
            <div className="pl-6 pb-2">
              {s.rows.map((r) => (
                <DockRow
                  key={r.id}
                  title={r.title}
                  detail={r.detail}
                  onClick={() => navigate(r.to)}
                />
              ))}
            </div>
          </details>
        ))}
    </div>
  );
}
