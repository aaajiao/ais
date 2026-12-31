import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useElementSize } from '@/hooks/useElementSize';
import { useHistoryRecord, useHistoryState } from '@/hooks/useHistoryState';
import {
  useMapGestures,
  type MapCamera,
} from '@/hooks/useMapGestures';
import { useIsCompact } from '@/hooks/useMediaQuery';
import type {
  VizEdition,
  VizLocation,
  VizHistory,
  VizArtwork,
} from '@/hooks/queries/useVisualizationData';
import {
  buildConstellation,
  buildGhostEditions,
  buildNodes,
  computeTrackedStat,
} from './diasporaUtils';
import { FALLBACK_FRAME, locationKey, namedKey, resolveNode } from './diasporaNodes';
import { DiasporaInfo } from './DiasporaInfo';
import { DiasporaLegend } from './DiasporaLegend';
import { DiasporaLists } from './DiasporaLists';
import { DiasporaMap } from './DiasporaMap';
import { InfoDock } from './InfoDock';
import { MapZoomControl } from './MapZoomControl';
import { useRevealAboveDock } from './useRevealAboveDock';
import { ViewDescription, ViewHeader } from './ViewHeader';

export interface DiasporaViewProps {
  artworks?: VizArtwork[];
  editions: VizEdition[];
  locations: VizLocation[];
  history: VizHistory[];
  /** 跨视图选中的 artwork id：对应的节点加外圈 + 从中心画虚线 */
  selectedArtworkId?: string | null;
  /** 跨视图同步的回调。Diaspora 目前只接收选中、不发起，保留以统一四个 view 的签名 */
  onArtworkSelect?: (artworkId: string | null) => void;
}

export default function DiasporaView({
  artworks = [],
  editions,
  locations,
  history,
  selectedArtworkId = null,
}: DiasporaViewProps) {
  const { t } = useTranslation('visualize');
  const isCompact = useIsCompact();

  // ─── 数据 ──────────────────────────────────────────────────────────────
  const artworkMap = useMemo(
    () => new Map(artworks.map((a) => [a.id, a])),
    [artworks]
  );
  const constellation = useMemo(
    () => buildConstellation(editions, locations),
    [editions, locations]
  );
  const ghosts = useMemo(
    () => buildGhostEditions(editions, artworks),
    [editions, artworks]
  );
  const stat = useMemo(
    () => computeTrackedStat(editions, locations),
    [editions, locations]
  );
  // 图上一个外部节点都没有时，用它判断是不是连工作室里的版本都没有
  const hasAnyNode = useMemo(
    () => buildNodes(editions, locations).length > 0,
    [editions, locations]
  );

  // ─── 地图 ──────────────────────────────────────────────────────────────
  const [measureRef, measured] = useElementSize<HTMLDivElement>();
  const frame = useMemo(
    () => (measured.width > 0 && measured.height > 0 ? measured : FALLBACK_FRAME),
    [measured]
  );
  const { initial: initialCamera, save: saveCamera } =
    useHistoryRecord<MapCamera>('diaspora.camera');
  const {
    surfaceRef,
    camera,
    isZoomed,
    isPanning,
    canZoomIn,
    canZoomOut,
    zoomIn,
    zoomOut,
    reset,
    onKeyDown,
  } = useMapGestures({
    viewport: frame,
    maxZoom: isCompact ? 6 : 4,
    initialCamera,
    onCameraChange: saveCamera,
  });
  const mapRef = useRef<HTMLDivElement | null>(null);
  const setMapRef = useCallback(
    (node: HTMLDivElement | null) => {
      mapRef.current = node;
      measureRef(node);
      surfaceRef(node);
    },
    [measureRef, surfaceRef]
  );

  // ─── 选中 ──────────────────────────────────────────────────────────────
  const [pinnedKey, setPinnedKey] = useHistoryState<string | null>('diaspora.pin', null);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  /** 矮横屏时信息卡片靠哪边：放在选中节点的对侧 */
  const [dockSide, setDockSide] = useState<'left' | 'right'>('right');

  const pinned = resolveNode(pinnedKey, constellation, ghosts);
  const active = pinned ?? resolveNode(hoveredKey, constellation, ghosts);
  const unpin = () => setPinnedKey(null);

  const selectedNodeKeys = useMemo(() => {
    const set = new Set<string>();
    if (!selectedArtworkId) return set;
    for (const n of constellation.locations) {
      if (n.artworkIds.includes(selectedArtworkId)) set.add(locationKey(n.id));
    }
    for (const n of constellation.namedPrivateBuyers) {
      if (n.artworkIds.includes(selectedArtworkId)) set.add(namedKey(n.id));
    }
    return set;
  }, [selectedArtworkId, constellation]);

  const findNode = (key: string) =>
    Array.from(mapRef.current?.querySelectorAll<SVGGElement>('[data-key]') ?? []).find(
      (el) => el.dataset.key === key
    );
  /** 按钮缩放：选中了节点就围绕它，否则围绕画面中心 */
  const zoomAnchor = () => {
    const box = pinnedKey && mapRef.current?.getBoundingClientRect();
    const node = pinnedKey ? findNode(pinnedKey)?.getBoundingClientRect() : undefined;
    if (!box || !node || node.width === 0) return undefined;
    const x = node.left + node.width / 2 - box.left;
    const y = node.top + node.height / 2 - box.top;
    const visible = x >= 0 && y >= 0 && x <= box.width && y <= box.height;
    return visible ? { x, y } : undefined;
  };

  const rootRef = useRevealAboveDock(pinnedKey, () =>
    pinnedKey ? findNode(pinnedKey) : null
  );

  // ─── 渲染 ──────────────────────────────────────────────────────────────
  const description = t('diaspora.description', {
    locations: constellation.locations.length,
    namedPrivate: constellation.namedPrivateBuyers.length,
  });
  const ratio = t('diaspora.stat.trackedRatio', {
    tracked: stat.tracked,
    total: stat.total,
    percent: stat.percent,
  });

  const isEmpty =
    constellation.locations.length === 0 &&
    constellation.namedPrivateBuyers.length === 0 &&
    constellation.anonymous.count === 0 &&
    !hasAnyNode;
  if (isEmpty) {
    return (
      <div className="space-y-4">
        <ViewHeader title={t('diaspora.heading')} description={description} />
        <div className="border border-border p-3 text-sm space-y-1">
          <div className="font-mono">{ratio}</div>
          <div className="text-xs text-muted-foreground italic">
            {t('diaspora.stateHint')}
          </div>
        </div>
        <div className="py-16 text-center text-sm text-muted-foreground">
          {t('empty')}
        </div>
      </div>
    );
  }

  const zoomControl = (
    <MapZoomControl
      zoom={camera.zoom}
      canZoomIn={canZoomIn}
      canZoomOut={canZoomOut}
      onZoomIn={() => zoomIn(zoomAnchor())}
      onZoomOut={() => zoomOut(zoomAnchor())}
      onReset={reset}
      isCompact={isCompact}
    />
  );

  const map = (
    <div key="map" className="space-y-1.5">
      {/* 电脑：跟以前一样，宽度占满、高度不超过 70vh。
          手机：高度取「顶栏 + 选项卡 + 标题行 + 导航」之外剩下的，一进来就能看全 */}
      <div
        className={
          'relative overflow-hidden border border-border w-full aspect-[1/1.15] min-h-64 short:min-h-52 ' +
          'max-h-[calc(100dvh-var(--spacing-header-mobile)-var(--spacing-nav-bottom)-env(safe-area-inset-top)-7rem)] ' +
          'lg:aspect-[1200/680] lg:min-h-0 lg:max-h-[70vh]'
        }
      >
        <div
          ref={setMapRef}
          onKeyDown={onKeyDown}
          className="absolute inset-0 select-none [-webkit-touch-callout:none] [-webkit-tap-highlight-color:transparent]"
          // 全图时单指留给页面滚动；放大后整块归地图
          style={{ touchAction: isZoomed ? 'none' : 'pan-y' }}
        >
          <DiasporaMap
            constellation={constellation}
            ghosts={ghosts}
            frame={frame}
            camera={camera}
            isPanning={isPanning}
            isZoomed={isZoomed}
            isCompact={isCompact}
            pinnedKey={pinned ? pinnedKey : null}
            hoveredKey={hoveredKey}
            selectedArtworkId={selectedArtworkId}
            selectedNodeKeys={selectedNodeKeys}
            onToggle={(key) => setPinnedKey((prev) => (prev === key ? null : key))}
            onTouchSelect={(key, side) => {
              setPinnedKey(key);
              if (side) setDockSide(side === 'left' ? 'right' : 'left');
            }}
            onBlankClick={unpin}
            onHover={setHoveredKey}
          />
        </div>
        {!isCompact && zoomControl}
      </div>
      <p className="text-xs text-muted-foreground">
        {t(isCompact ? 'diaspora.zoom.hintTouch' : 'diaspora.zoom.hintMouse')}
      </p>
    </div>
  );

  const notes = (
    <>
      <div className="text-xs text-muted-foreground italic">
        {t('diaspora.stateHint')}
      </div>
      <div className="text-xs text-muted-foreground">
        {t('diaspora.constellation.timelineLegend')}
      </div>
      {ghosts.length > 0 && (
        <div className="text-xs" data-testid="diaspora-stat-untracked-hint">
          {t('diaspora.stat.untrackedHint', { count: ghosts.length })}
        </div>
      )}
    </>
  );

  return (
    <div ref={rootRef} className="space-y-3 lg:space-y-4">
      <ViewHeader
        title={t('diaspora.heading')}
        description={description}
        aside={isCompact && zoomControl}
      />
      {isCompact ? (
        <>
          {map}
          <DiasporaLegend />
          <div className="space-y-1">
            <div className="font-mono text-xs">{ratio}</div>
            {notes}
          </div>
          <ViewDescription>{description}</ViewDescription>
          <DiasporaLists
            constellation={constellation}
            ghosts={ghosts}
            artworkMap={artworkMap}
          />
        </>
      ) : (
        <>
          <div className="border border-border p-3 text-sm space-y-1">
            <div className="font-mono">{ratio}</div>
            {notes}
          </div>
          <DiasporaLegend />
          {map}
        </>
      )}

      <InfoDock
        selected={pinned ? pinnedKey : null}
        onClose={unpin}
        closeLabel={t('diaspora.pin.unpinAria')}
        side={dockSide}
      >
        {active ? (
          <DiasporaInfo
            active={active}
            isPinned={pinned !== null}
            isCompact={isCompact}
            editions={editions}
            artworkMap={artworkMap}
            onUnpin={unpin}
          />
        ) : (
          <>
            <div className="text-muted-foreground">
              {t('diaspora.constellation.summary.overview', {
                locations: constellation.locations.length,
                namedPrivate: constellation.namedPrivateBuyers.length,
                anonymous: constellation.anonymous.count,
              })}
            </div>
            {history.length > 0 && (
              <div className="text-muted-foreground opacity-60">
                {t('diaspora.summary.overview', {
                  nodes:
                    constellation.locations.length +
                    constellation.namedPrivateBuyers.length,
                  edges: history.filter((h) => h.action === 'location_change').length,
                })}
              </div>
            )}
          </>
        )}
      </InfoDock>
    </div>
  );
}
