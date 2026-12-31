import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { projectPoint, type MapCamera, type Viewport } from '@/hooks/useMapGestures';
import {
  aspectXForWidth,
  countryToISO2,
  generateOrganicPath,
  getNodeVisual,
  layoutConstellation,
  layoutGhostRing,
  type ConstellationData,
  type GhostEdition,
  type NodeVisual,
} from './diasporaUtils';
import { artistSummary } from './artistSummary';
import { placeLabels, type LabelRequest } from './diasporaLabels';
import { estimateTextWidth } from './svgText';
import {
  ARTIST_NODE_KEY,
  LAYOUT_H,
  anonymousKey,
  ghostKey,
  locationKey,
  namedKey,
} from './diasporaNodes';
import { nearestTargets, useTouchTap } from './useTouchTap';

const MONO = 'ui-monospace, monospace';
const ARTIST_R = 12;
const GHOST_R = 4;
/** 再点一次同一位置时，只在真正叠在手指下的元素之间轮换 */
const OVERLAP_SLOP = 8;

export interface DiasporaMapProps {
  constellation: ConstellationData;
  ghosts: GhostEdition[];
  frame: Viewport;
  camera: MapCamera;
  isPanning: boolean;
  isZoomed: boolean;
  isCompact: boolean;
  pinnedKey: string | null;
  hoveredKey: string | null;
  selectedArtworkId: string | null;
  selectedNodeKeys: ReadonlySet<string>;
  /** 鼠标 / 键盘激活节点 */
  onToggle: (key: string) => void;
  /** 手指选中；null = 取消选中。side = 节点在图的哪半边 */
  onTouchSelect: (key: string | null, side?: 'left' | 'right') => void;
  /** 鼠标点在空白处 */
  onBlankClick: () => void;
  onHover: (key: string | null) => void;
}

/** 名字太长时截断；放大后空间变大，允许更长 */
function shorten(name: string, max: number): string {
  return name.length > max ? name.slice(0, max - 2) + '…' : name;
}

export function DiasporaMap({
  constellation,
  ghosts,
  frame,
  camera,
  isPanning,
  isZoomed,
  isCompact,
  pinnedKey,
  hoveredKey,
  selectedArtworkId,
  selectedNodeKeys,
  onToggle,
  onTouchSelect,
  onBlankClick,
  onHover,
}: DiasporaMapProps) {
  const { t } = useTranslation('visualize');
  const { t: tStatus } = useTranslation('status');
  const navigate = useNavigate();
  const { pointerProps, isTouch, isTouchTap, tapPoint } = useTouchTap(isCompact);

  // ─── 布局（只跟数据和容器宽高比有关，缩放平移不重算）─────────────────────
  const baseScale = frame.height / LAYOUT_H;
  const layoutW = (LAYOUT_H * frame.width) / frame.height;
  const { layout, ghostPoints, aspectX } = useMemo(() => {
    const options = {
      width: layoutW,
      height: LAYOUT_H,
      aspectX: aspectXForWidth(layoutW),
    };
    return {
      layout: layoutConstellation(constellation, {
        ...options,
        radiusScale: 1 / Math.sqrt(baseScale),
      }),
      ghostPoints: layoutGhostRing(ghosts, options),
      aspectX: options.aspectX,
    };
  }, [constellation, ghosts, layoutW, baseScale]);

  // 节点轮廓按 id 生成，缩放时只改 transform，不重算 path
  const outlines = useMemo(() => {
    const m = new Map<string, { visual: NodeVisual; d: string }>();
    for (const { node } of layout.locationPoints) {
      const visual = getNodeVisual('location', node.type, node.editionCount);
      m.set(locationKey(node.id), {
        visual,
        d: generateOrganicPath(0, 0, visual.r, node.id),
      });
    }
    for (const { node } of layout.namedPoints) {
      const visual = getNodeVisual('named_private', null, node.editionCount);
      m.set(namedKey(node.id), {
        visual,
        d: generateOrganicPath(0, 0, visual.r, node.id),
      });
    }
    return m;
  }, [layout]);

  // ─── 布局坐标 → 屏幕 ────────────────────────────────────────────────────
  // 地图式缩放：位置按倍数拉开，节点按平方根变大，文字基本不变。放大是为了把挤在
  // 一起的节点分开、让名字放得下，不是把同一张图拉大。
  const scale = baseScale * camera.zoom;
  const nodeScale = Math.sqrt(scale);
  const fontSize =
    (isCompact ? 11 : 10) + Math.min(3, Math.log2(camera.zoom) * 1.2);
  const lineHeight = fontSize * 1.2;
  const project = (p: { x: number; y: number }) =>
    projectPoint(camera, p.x / layoutW, p.y / LAYOUT_H, frame);

  const center = project(layout.center);
  const artistR = ARTIST_R * nodeScale;
  const dustR = getNodeVisual('anonymous', null, 1).r * nodeScale;
  const ghostR = GHOST_R * nodeScale;

  const locations = layout.locationPoints.map((p) => {
    const key = locationKey(p.node.id);
    const { visual, d } = outlines.get(key)!;
    return { key, node: p.node, visual, d, ...project(p), r: visual.r * nodeScale };
  });
  const buyers = layout.namedPoints.map((p) => {
    const key = namedKey(p.node.id);
    const { visual, d } = outlines.get(key)!;
    return { key, node: p.node, visual, d, ...project(p), r: visual.r * nodeScale };
  });
  const anonymous = layout.anonymousPoints.map((p) => ({
    key: anonymousKey(p.editionId),
    point: p,
    ...project(p),
    r: dustR,
  }));
  const inbox = ghostPoints.map((p) => ({
    key: ghostKey(p.ghost.editionId),
    ghost: p.ghost,
    ...project(p),
    r: ghostR,
  }));

  // ─── 标签 ───────────────────────────────────────────────────────────────
  const activeKey = pinnedKey ?? hoveredKey;
  // 小屏全图时只写名字；放大后再补国家代码，名字也放宽
  const roomy = !isCompact || camera.zoom >= 2;
  const artistLine = t('diaspora.constellation.centerLabel');
  // 手机上这一行比图还宽，放到选中后的信息卡片里
  const artistSubLine = isCompact ? '' : artistSummary(constellation.artist, t);
  const artistLabelW = Math.max(
    estimateTextWidth(artistLine, fontSize),
    estimateTextWidth(artistSubLine, fontSize - 1)
  );
  const artistLabelY = center.y + artistR + fontSize + 3;

  const labelText = new Map<string, string[]>();
  const requests: LabelRequest[] = [];
  const request = (
    n: { key: string; x: number; y: number; r: number },
    lines: string[],
    weight: number
  ) => {
    labelText.set(n.key, lines);
    requests.push({
      key: n.key,
      x: n.x,
      y: n.y,
      r: n.r,
      lines,
      priority: weight + (selectedNodeKeys.has(n.key) ? 1000 : 0),
      forced: n.key === activeKey,
    });
  };
  for (const n of locations) {
    const iso2 = roomy ? countryToISO2(n.node.country) : '';
    const name = shorten(n.node.name, camera.zoom >= 2 ? 28 : 18);
    // 机构比私人买家先放名字：同样件数下，机构名是这张图的地标
    request(n, iso2 ? [name, iso2] : [name], n.node.editionCount + 0.5);
  }
  for (const n of buyers) {
    request(n, [shorten(n.node.name, camera.zoom >= 2 ? 24 : 14)], n.node.editionCount);
  }
  const labels = placeLabels(requests, {
    width: frame.width,
    height: frame.height,
    fontSize,
    lineHeight,
    reserved: [
      {
        x0: center.x - artistLabelW / 2 - 2,
        x1: center.x + artistLabelW / 2 + 2,
        y0: center.y - artistR,
        y1: artistLabelY + (artistSubLine ? lineHeight : 0) + 3,
      },
    ],
    obstacles: [...locations, ...buyers.map((n) => ({ ...n, soft: true }))],
    allowOverSoft: !isCompact,
  });

  const renderLabel = (key: string, opacity: number) => {
    const at = labels.get(key);
    const lines = labelText.get(key);
    if (!lines) return null;
    // 放不下的名字留一个空元素，不能卸载：手指如果正好从这个名字上开始拖，元素一消失
    // 后续的 touchmove / touchend 就收不到，图会停在半路
    if (!at) return lines.map((_, i) => <text key={i} />);
    return lines.map((line, i) => (
      <text
        key={i}
        x={at.x}
        y={at.y + i * lineHeight}
        textAnchor={at.anchor}
        // 描一圈底色，压在连线上时仍然读得清
        className={
          i === 0
            ? 'fill-foreground stroke-background'
            : 'fill-muted-foreground stroke-background'
        }
        strokeWidth={3}
        paintOrder="stroke"
        fontSize={i === 0 ? fontSize : fontSize - 1}
        fontFamily={MONO}
        opacity={key === activeKey ? 1 : opacity}
      >
        {line}
      </text>
    ));
  };

  // ─── 事件 ───────────────────────────────────────────────────────────────
  /** 手指：不看 DOM 命中了谁，找离手指最近的节点 */
  const handleSurfaceClick = (e: React.MouseEvent) => {
    if (!isTouchTap()) {
      onBlankClick();
      return;
    }
    onHover(null); // 混用鼠标时，之前指着的节点不再算
    const { x, y } = tapPoint(e.currentTarget);
    const targets = [
      ...locations,
      ...buyers,
      { key: ARTIST_NODE_KEY, x: center.x, y: center.y, r: artistR },
      ...anonymous,
      ...inbox,
    ];
    const near = nearestTargets(targets, x, y);
    // 再点一次同一处：叠在手指下的轮流选，轮完取消
    const stacked = nearestTargets(targets, x, y, OVERLAP_SLOP);
    const i = stacked.findIndex((n) => n.key === pinnedKey);
    const next = i >= 0 ? stacked[i + 1] : near[0];
    onTouchSelect(next?.key ?? null, x < frame.width / 2 ? 'left' : 'right');
  };

  /** 键盘 + 鼠标的公共属性。双击是放大，第二下不再切换选中 */
  const nodeProps = (key: string, onActivate: () => void) => ({
    'data-key': key,
    role: 'button',
    tabIndex: 0,
    className:
      'cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-foreground',
    onMouseEnter: () => {
      if (!isTouch()) onHover(key);
    },
    onMouseLeave: () => onHover(null),
    onClick: (e: React.MouseEvent) => {
      // 手指点：冒泡给画布，由画布找最近的节点
      if (isTouchTap()) return;
      e.stopPropagation();
      if (e.detail > 1) return;
      onActivate();
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onActivate();
      }
    },
  });
  const openEdition = (id: string) => () => navigate(`/editions/${id}`);

  /** 钉住 / hover / 跨视图选中的外圈 */
  const renderRings = (
    key: string,
    x: number,
    y: number,
    r: number,
    selectionTestId?: string
  ) => {
    const isPinned = key === pinnedKey;
    return (
      <>
        {selectedNodeKeys.has(key) && (
          <circle
            data-testid={selectionTestId}
            cx={x}
            cy={y}
            r={r + 5}
            fill="none"
            className="stroke-foreground"
            strokeWidth={1.5}
            strokeDasharray="2 2"
          />
        )}
        {isPinned && (
          <circle
            cx={x}
            cy={y}
            r={r + 7}
            fill="none"
            className="stroke-foreground diaspora-pin-pulse"
            strokeWidth={1.5}
          />
        )}
        {key === hoveredKey && !pinnedKey && (
          <circle
            cx={x}
            cy={y}
            r={r + 4}
            fill="none"
            className="stroke-foreground"
            strokeWidth={0.5}
            opacity={0.4}
          />
        )}
      </>
    );
  };

  const selectionEdges = selectedArtworkId
    ? [
        ...locations.map((n) => ({ n, testId: `constellation-selection-edge-${n.node.id}` })),
        ...buyers.map((n) => ({
          n,
          testId: `constellation-selection-edge-named-${n.node.id}`,
        })),
      ].filter(({ n }) => selectedNodeKeys.has(n.key))
    : [];

  return (
    <svg
      viewBox={`0 0 ${frame.width} ${frame.height}`}
      className={`absolute inset-0 w-full h-full ${isPanning ? '[&_*]:cursor-grabbing' : ''}`}
      style={{ cursor: isPanning ? 'grabbing' : isZoomed ? 'grab' : 'default' }}
      role="img"
      aria-label={t('diaspora.heading')}
      {...pointerProps}
      onClick={handleSurfaceClick}
    >
      {/* ─── Time-spiral 参考圈（inner / outer-data / ghost）─────────────
          节点的 x 按 aspectX 拉伸，参考圈必须用同一个椭圆，否则"离中心多远 =
          多晚"读不出来 */}
      {[layout.geometry.rInner, layout.geometry.rOuterData, layout.geometry.rGhost].map(
        (r) => (
          <ellipse
            key={r}
            cx={center.x}
            cy={center.y}
            rx={r * aspectX * scale}
            ry={r * scale}
            fill="none"
            className="stroke-foreground"
            strokeWidth={1}
            strokeDasharray="2 5"
            opacity={0.15}
          />
        )
      )}

      {/* ─── 待补全位置的版本：空心小圆，鼠标点击直接打开去补 ─────────── */}
      {inbox.map(({ key, ghost, x, y, r }) => (
        <g
          key={key}
          data-testid={`constellation-ghost-${ghost.editionId}`}
          aria-label={t('diaspora.constellation.aria.ghost', {
            title: ghost.title ?? '—',
            inv: ghost.inventoryNumber ?? '—',
            status: tStatus(ghost.status),
          })}
          {...nodeProps(key, openEdition(ghost.editionId))}
        >
          <title>{`${ghost.title ?? '—'} · ${ghost.inventoryNumber ?? '—'} · ${tStatus(ghost.status)}`}</title>
          <circle
            cx={x}
            cy={y}
            r={r}
            fill="none"
            className="stroke-foreground"
            strokeWidth={1}
            opacity={key === pinnedKey ? 1 : 0.55}
            pointerEvents="all"
          />
          {key === pinnedKey && renderRings(key, x, y, r)}
        </g>
      ))}

      {/* ─── Edges: 只画 location ↔ artist ─────────────────────────────── */}
      {locations.map((n) => (
        <line
          key={`edge-${n.key}`}
          x1={center.x}
          y1={center.y}
          x2={n.x}
          y2={n.y}
          className="stroke-foreground"
          strokeWidth={Math.max(0.5, Math.min(2, n.node.editionCount / 5))}
          opacity={0.3}
        />
      ))}
      {selectionEdges.map(({ n, testId }) => (
        <line
          key={testId}
          data-testid={testId}
          x1={center.x}
          y1={center.y}
          x2={n.x}
          y2={n.y}
          className="stroke-foreground"
          strokeWidth={1.2}
          strokeDasharray="3 3"
          opacity={0.85}
        />
      ))}

      {/* ─── 匿名流向：每个版本一个灰实心点，按 sale_date 进 time-spiral ──── */}
      {anonymous.map(({ key, point, x, y, r }) => {
        const isSelected =
          !!selectedArtworkId && point.artworkId === selectedArtworkId;
        return (
          <g
            key={key}
            aria-label={t('diaspora.constellation.aria.anonymous', {
              date: point.sale_date ?? '—',
            })}
            {...nodeProps(key, openEdition(point.editionId))}
          >
            <title>
              {point.sale_date
                ? t('diaspora.tooltip.anonymousWithDate', { date: point.sale_date })
                : t('diaspora.tooltip.anonymousNoDate')}
            </title>
            <circle
              data-testid={`constellation-anon-${point.editionId}`}
              cx={x}
              cy={y}
              r={r}
              className="fill-foreground"
              opacity={isSelected || key === pinnedKey ? 1 : 0.55}
              pointerEvents="all"
            />
            {key === pinnedKey && renderRings(key, x, y, r)}
          </g>
        );
      })}

      {/* ─── 机构 ──────────────────────────────────────────────────────── */}
      {/* 节点形态按 visual.shape 分支（单色，靠填充方式 + 几何区分类型）：
          blob-solid 美术馆 / blob-outline 画廊 / blob-with-ring 私人收藏 / square 其他 */}
      {locations.map(({ key, node, visual, d, x, y, r }) => {
        const isPinned = key === pinnedKey;
        const opacity = isPinned ? 1 : visual.opacity;
        return (
          <g
            key={key}
            data-node={node.id}
            data-testid={`constellation-location-${node.id}`}
            aria-label={`${node.name} — ${t('diaspora.tooltip.editions', { count: node.editionCount })}`}
            aria-pressed={isPinned}
            {...nodeProps(key, () => onToggle(key))}
          >
            <title>{node.name}</title>
            {renderRings(key, x, y, r, `constellation-selection-ring-${node.id}`)}
            {visual.shape === 'square' ? (
              <rect
                data-shape={visual.shape}
                x={x - r * 0.85}
                y={y - r * 0.85}
                width={r * 1.7}
                height={r * 1.7}
                className="fill-foreground"
                opacity={opacity}
                pointerEvents="all"
              />
            ) : (
              <path
                data-shape={visual.shape}
                d={d}
                transform={`translate(${x} ${y}) scale(${nodeScale})`}
                fill={visual.shape === 'blob-outline' ? 'none' : undefined}
                className={
                  visual.shape === 'blob-outline' ? 'stroke-foreground' : 'fill-foreground'
                }
                strokeWidth={visual.shape === 'blob-outline' ? 1.5 : undefined}
                vectorEffect="non-scaling-stroke"
                opacity={opacity}
                pointerEvents="all"
              />
            )}
            {visual.innerRingR !== null && (
              <circle
                data-testid={`constellation-private-inner-${node.id}`}
                cx={x}
                cy={y}
                r={visual.innerRingR * nodeScale}
                fill="none"
                className="stroke-background"
                strokeWidth={1.2}
                opacity={visual.opacity}
              />
            )}
            {renderLabel(key, 0.75)}
          </g>
        );
      })}

      {/* ─── 私人买家 ──────────────────────────────────────────────────── */}
      {buyers.map(({ key, node, visual, d, x, y, r }) => {
        const isPinned = key === pinnedKey;
        return (
          <g
            key={key}
            data-node={`named-${node.id}`}
            data-testid={`constellation-named-${node.id}`}
            aria-label={t('diaspora.constellation.aria.namedPrivate', {
              name: node.name,
              count: node.editionCount,
            })}
            aria-pressed={isPinned}
            {...nodeProps(key, () => onToggle(key))}
          >
            <title>{node.name}</title>
            {renderRings(key, x, y, r, `constellation-selection-ring-named-${node.id}`)}
            <path
              d={d}
              transform={`translate(${x} ${y}) scale(${nodeScale})`}
              className="fill-foreground"
              opacity={isPinned ? 0.9 : visual.opacity}
              pointerEvents="all"
            />
            {renderLabel(key, 0.7)}
          </g>
        );
      })}

      {/* ─── 中心：艺术家 ──────────────────────────────────────────────── */}
      <g
        data-node="aaajiao"
        data-testid="constellation-artist"
        aria-label={t('diaspora.constellation.aria.artistAction')}
        aria-pressed={pinnedKey === ARTIST_NODE_KEY}
        {...nodeProps(ARTIST_NODE_KEY, () => onToggle(ARTIST_NODE_KEY))}
      >
        <title>{artistLine}</title>
        {renderRings(ARTIST_NODE_KEY, center.x, center.y, artistR)}
        <circle
          cx={center.x}
          cy={center.y}
          r={artistR + 2}
          fill="none"
          className="stroke-foreground"
          strokeWidth={0.5}
          opacity={0.4}
        />
        <circle
          cx={center.x}
          cy={center.y}
          r={artistR}
          className="fill-foreground"
          pointerEvents="all"
        />
        <text
          x={center.x}
          y={artistLabelY}
          textAnchor="middle"
          className="fill-foreground stroke-background"
          strokeWidth={3}
          paintOrder="stroke"
          fontSize={fontSize}
          fontFamily={MONO}
        >
          {artistLine}
        </text>
        {artistSubLine && (
          <text
            x={center.x}
            y={artistLabelY + lineHeight}
            textAnchor="middle"
            className="fill-muted-foreground stroke-background"
            strokeWidth={3}
            paintOrder="stroke"
            fontSize={fontSize - 1}
            fontFamily={MONO}
          >
            {artistSubLine}
          </text>
        )}
      </g>
    </svg>
  );
}
