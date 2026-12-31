import type { TFunction } from 'i18next';
import type { ArtistCenterNode } from './diasporaUtils';

/** 中心节点的一行概况：工作室 / 在库 / 外借 / 流出，为 0 的段省略 */
export function artistSummary(
  artist: ArtistCenterNode,
  t: TFunction<'visualize'>
): string {
  const segments = [
    ['centerSubSegStudios', artist.studios.length],
    ['centerSubSegHeld', artist.heldEditionIds.length],
    ['centerSubSegOnLoan', artist.totalOnLoanCount],
    ['centerSubSegOutflow', artist.totalOutflowCount],
  ] as const;
  const visible = segments.filter(([, count]) => count > 0);
  if (visible.length === 0) return t('diaspora.constellation.centerSubLabelEmpty');
  return visible
    .map(([key, count]) => t(`diaspora.constellation.${key}`, { count }))
    .join(' · ');
}
