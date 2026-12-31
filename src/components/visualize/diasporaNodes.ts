import type { Viewport } from '@/hooks/useMapGestures';
import type {
  AnonymousItem,
  ArtistCenterNode,
  ConstellationData,
  GhostEdition,
  LocationConstellationNode,
  NamedPrivateNode,
} from './diasporaUtils';

/** 布局坐标系的高度。宽度按容器宽高比推出来，1200×680 是设计时的基准 */
export const LAYOUT_H = 680;
/** 还没量到容器时（首帧 / 测试环境）的尺寸 */
export const FALLBACK_FRAME: Viewport = { width: 1200, height: LAYOUT_H };

/** 节点复合 key："kind:id"。钉住 / hover / 标签 / 触摸命中共用 */
export const ARTIST_NODE_KEY = 'artist:center';
export const locationKey = (id: string) => `location:${id}`;
export const namedKey = (id: string) => `named:${id}`;
export const ghostKey = (editionId: string) => `ghost:${editionId}`;
export const anonymousKey = (editionId: string) => `anon:${editionId}`;

function parseNodeKey(key: string): { kind: string; id: string } {
  const i = key.indexOf(':');
  return { kind: key.slice(0, i), id: key.slice(i + 1) };
}

/** 正在看的节点（钉住的，或鼠标指着的） */
export type ActiveNode =
  | { kind: 'artist'; node: ArtistCenterNode }
  | { kind: 'location'; node: LocationConstellationNode }
  | { kind: 'named_private'; node: NamedPrivateNode }
  | { kind: 'ghost'; node: GhostEdition }
  | { kind: 'anonymous'; node: AnonymousItem };

export function resolveNode(
  key: string | null,
  constellation: ConstellationData,
  ghosts: GhostEdition[]
): ActiveNode | null {
  if (!key) return null;
  if (key === ARTIST_NODE_KEY) return { kind: 'artist', node: constellation.artist };
  const { kind, id } = parseNodeKey(key);
  switch (kind) {
    case 'location': {
      const node = constellation.locations.find((n) => n.id === id);
      return node ? { kind: 'location', node } : null;
    }
    case 'named': {
      const node = constellation.namedPrivateBuyers.find((n) => n.id === id);
      return node ? { kind: 'named_private', node } : null;
    }
    case 'ghost': {
      const node = ghosts.find((g) => g.editionId === id);
      return node ? { kind: 'ghost', node } : null;
    }
    case 'anon': {
      const node = constellation.anonymous.items.find((a) => a.editionId === id);
      return node ? { kind: 'anonymous', node } : null;
    }
    default:
      return null;
  }
}
