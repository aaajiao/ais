import { TimelineScrubSurface } from './TimelineScrubSurface';
import { estimateTextWidth } from './svgText';
import { visibleYearLabels } from './strataUtils';
import { useTimelineScrubber } from './useTimelineScrubber';

/**
 * StrataTimelineRibbon — Strata 视图顶部的"年份地层"播头。
 *
 * 单一职责：在 yearRange 上拖一个 ▼ marker，配套 drop line 穿透整个 swimlane 区。
 * 视觉表达：
 *   - 年份 tick 本身就是 axis 的 ticks，间距均匀（colW × yearCount）
 *   - ▼ 居于 currentYear tick 上方
 *   - drop line 从 marker 底 → swimlane 底，stroke-dasharray="2 3" opacity=0.3
 *   - 点击 / 拖动 / 键盘由 <TimelineScrubSurface /> 负责
 *
 * 不接 URL state / view state，播放按钮也在 view 里（<TimelinePlayButton />）。
 *
 * 嵌入方式：view 把它作为 <g> 嵌入自己的 SVG 中（共享坐标系）。
 */

export interface StrataTimelineRibbonProps {
  /** 升序连续 year 数组（含空年份） */
  years: number[];
  /** 当前 cutoff year，必须在 years 内 */
  currentYear: number;
  /** 拖动途中 / 键盘步进 */
  onYearChange: (y: number) => void;
  /** 松手 */
  onYearCommit?: (y: number) => void;
  /** 触摸变成了滚页面，撤销 */
  onYearCancel?: () => void;
  /** 播放推进一步；省略时走 onYearChange */
  onPlayStep?: (y: number) => void;
  /** 父 SVG 中 ribbon 的 x 起点（避开左侧 label 列） */
  xOffset: number;
  /** axis 区域宽度（= yearCount × colW），tick 在此宽度内均分 */
  axisWidth: number;
  /** ribbon 顶端在父 SVG 中的 y */
  yTop: number;
  /** ribbon 自身高度，整条都能点。手机至少 44 */
  ribbonH: number;
  /** marker 下方虚线长度（= swimlane 总高度）；为 0 时不画 */
  dropLineH: number;
  /** tick 文字字号 */
  fontSize?: number;
  /** 外部播放状态（view 控） */
  playing: boolean;
  /** play 自然结束时回调 */
  onPlayComplete?: () => void;
}

/** marker 三角尺寸 */
const MARKER_SIZE = 7;

export default function StrataTimelineRibbon(props: StrataTimelineRibbonProps) {
  const {
    years,
    currentYear,
    onYearChange,
    onYearCommit,
    onYearCancel,
    onPlayStep = onYearChange,
    xOffset,
    axisWidth,
    yTop,
    ribbonH,
    dropLineH,
    fontSize = 9,
    playing,
    onPlayComplete,
  } = props;

  const { currentIdx, enabled } = useTimelineScrubber<number>({
    values: years,
    current: currentYear,
    onChange: onPlayStep,
    playing,
    onPlayComplete,
  });

  if (!enabled) return null;

  const len = years.length;
  /** 每个 tick 占据的逻辑宽度 —— tick 中心跟下方 year column 中心严格对齐 */
  const tickW = axisWidth / len;
  /** 把 index 转 ribbon 内 x（tick 中心） */
  const idxToX = (idx: number) => idx * tickW + tickW / 2;

  const baselineY = ribbonH - 6;
  const markerCx = idxToX(currentIdx);
  // ▼ 顶尖在 baseline，底两点向上
  const markerTopY = baselineY - MARKER_SIZE;

  // 当前年份的四位数 label；到两端时往里收，不压到旁边的类型列、不出画布
  const captionSize = fontSize + 1;
  const captionHalfW = estimateTextWidth(String(currentYear), captionSize) / 2 + 1;
  const captionX = Math.max(
    captionHalfW,
    Math.min(axisWidth - captionHalfW, markerCx)
  );
  const tickHalfW = estimateTextWidth('00', fontSize) / 2;

  const yearLabels = visibleYearLabels(years, tickW, fontSize);
  /** 跟当前年份 label 挤在一起的不标 */
  const showLabelAt = (year: number, idx: number) =>
    yearLabels.has(year) &&
    Math.abs(idxToX(idx) - captionX) > captionHalfW + tickHalfW + 3;

  return (
    <g
      data-testid="visualize-timeline"
      transform={`translate(${xOffset}, ${yTop})`}
    >
      {/* baseline */}
      <line
        x1={0}
        y1={baselineY}
        x2={axisWidth}
        y2={baselineY}
        stroke="currentColor"
        strokeWidth={1}
        opacity={0.5}
        className="text-foreground"
      />

      {/* ticks + year labels */}
      {years.map((year, idx) => {
        const x = idxToX(idx);
        const isCurrent = idx === currentIdx;
        return (
          <g key={year}>
            <line
              x1={x}
              y1={baselineY - 4}
              x2={x}
              y2={baselineY}
              stroke="currentColor"
              strokeWidth={1}
              opacity={isCurrent ? 0.9 : 0.5}
              className="text-foreground"
            />
            {showLabelAt(year, idx) && (
              <text
                x={x}
                y={baselineY - 8}
                textAnchor="middle"
                fontSize={fontSize}
                fontFamily="ui-monospace, monospace"
                className="fill-muted-foreground"
                opacity={0.7}
              >
                {String(year).slice(2)}
              </text>
            )}
          </g>
        );
      })}

      {/* ▼ marker —— 跟 axis tick 严格对齐 */}
      <polygon
        points={`${markerCx},${baselineY} ${markerCx - MARKER_SIZE / 2},${markerTopY} ${markerCx + MARKER_SIZE / 2},${markerTopY}`}
        className="fill-foreground"
      />
      {/* 当前 year label —— 在 marker 上方，加粗以与其他 tick 区分；
          data-testid 保留让 view 测试无需改动 */}
      <text
        x={captionX}
        y={markerTopY - 4}
        textAnchor="middle"
        fontSize={captionSize}
        fontFamily="ui-monospace, monospace"
        className="fill-foreground font-bold"
        data-testid="visualize-timeline-current"
      >
        {String(currentYear)}
      </text>

      {/* 垂直 drop line：从 marker 底（baseline）一直画到 swimlane 区底 */}
      {dropLineH > 0 && (
        <line
          x1={markerCx}
          y1={baselineY}
          x2={markerCx}
          y2={baselineY + dropLineH}
          stroke="currentColor"
          strokeWidth={1}
          opacity={0.3}
          strokeDasharray="2 3"
          className="text-foreground pointer-events-none"
        />
      )}

      <TimelineScrubSurface
        testId="strata-ribbon-scrub"
        values={years}
        currentIdx={currentIdx}
        width={axisWidth}
        height={ribbonH}
        pick={(x) => years[Math.min(len - 1, Math.floor(x / tickW))]}
        onChange={onYearChange}
        onCommit={onYearCommit}
        onCancel={onYearCancel}
        valueText={String(currentYear)}
      />
    </g>
  );
}
