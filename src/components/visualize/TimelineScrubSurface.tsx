import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

export interface TimelineScrubSurfaceProps<T> {
  values: readonly T[];
  currentIdx: number;
  width: number;
  height: number;
  /** 触控区两端各多出多少（本地坐标）。标记停在轴的尽头时，外侧那一半也要按得住 */
  overhang?: number;
  /** 把轴上的位置换成最近的值。x 是本地坐标 0..width；slop 是手指半径对应的本地长度 */
  pick: (x: number, slop: number) => T;
  /** 拖动途中 */
  onChange: (value: T) => void;
  /** 松手 / 键盘一步 */
  onCommit?: (value: T) => void;
  /** 触摸被浏览器拿去滚页面，撤销预览 */
  onCancel?: () => void;
  valueText: string;
  testId?: string;
}

/** 手指横向移动超过这么多（CSS px）才算在拖时间轴，之前还可能是想滚页面 */
const TOUCH_SLOP = 8;
const FINGER_R = 22;

/**
 * 时间轴的点击 / 拖动区。放在 ribbon `<g>` 的最上层。
 *
 * 为什么不用 `<input type="range">` 直接接指针：WebKit 对 SVG `foreignObject` 里透明
 * input 的命中位置算得不对，点「20」会落到别的年份；而且 range 按序号等分，日期不
 * 等距时滑块和 ▼ 对不上。所以指针走透明 rect + 自己换算，input 只留给键盘和读屏。
 *
 * 触摸：先等一等看手指往哪走。横向 → 拖时间轴；竖向 → 浏览器滚页面并发 pointercancel，
 * 一个值都不改；没动就抬起 → 点到哪算哪。要生效，外层 svg 根元素必须设
 * `touch-action: pan-y pinch-zoom`（写在内部 rect 上 WebKit 不认）。
 */
export function TimelineScrubSurface<T>({
  values,
  currentIdx,
  width,
  height,
  overhang = 0,
  pick,
  onChange,
  onCommit,
  onCancel,
  valueText,
  testId,
}: TimelineScrubSurfaceProps<T>) {
  const { t } = useTranslation('visualize');
  const [focused, setFocused] = useState(false);
  const drag = useRef<{ startX: number; active: boolean; value: T | null } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pressedByTouch = useRef(false);

  const valueAt = (e: React.PointerEvent<SVGRectElement>): T => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scale = rect.width > 0 ? (width + overhang * 2) / rect.width : 0;
    const x = Math.max(0, Math.min(width, (e.clientX - rect.left) * scale - overhang));
    return pick(x, e.pointerType === 'touch' ? FINGER_R * scale : 0);
  };
  const scrub = (e: React.PointerEvent<SVGRectElement>) => {
    const next = valueAt(e);
    if (!drag.current) return;
    const previous = drag.current.value ?? values[currentIdx];
    drag.current.value = next;
    if (next !== previous) onChange(next);
  };

  return (
    <>
      <foreignObject x={0} y={0} width={width} height={height} pointerEvents="none">
        <input
          ref={inputRef}
          type="range"
          min={0}
          max={values.length - 1}
          step={1}
          value={currentIdx}
          onChange={(e) => {
            const next = values[Number(e.target.value)];
            onChange(next);
            onCommit?.(next);
          }}
          // 鼠标点时间轴也会把焦点给它（见下面的 onMouseDown），那时不画焦点框
          onFocus={() => setFocused(!drag.current)}
          onKeyDown={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          aria-label={t('timeline.ariaSlider')}
          aria-valuemin={0}
          aria-valuemax={values.length - 1}
          aria-valuenow={currentIdx}
          aria-valuetext={valueText}
          style={{
            display: 'block',
            width: '100%',
            height: '100%',
            margin: 0,
            padding: 0,
            opacity: 0,
            pointerEvents: 'none',
          }}
        />
      </foreignObject>
      <rect
        data-testid={testId}
        x={-overhang}
        y={0}
        width={width + overhang * 2}
        height={height}
        fill="transparent"
        pointerEvents="all"
        // input 是透明的，键盘焦点画在这里
        className={focused ? 'stroke-foreground' : undefined}
        strokeWidth={focused ? 1 : 0}
        style={{ cursor: 'pointer' }}
        onPointerDown={(e) => {
          if (e.button > 0) return;
          // happy-dom 没实现；手指滑出时间轴之后也要继续收到 move
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            /* noop */
          }
          const isTouch = e.pointerType === 'touch';
          pressedByTouch.current = isTouch;
          drag.current = { startX: e.clientX, active: !isTouch, value: null };
          if (!isTouch) scrub(e);
        }}
        // 鼠标点完可以接着按方向键一格一格走
        onMouseDown={(e) => {
          if (pressedByTouch.current || e.button > 0) return;
          e.preventDefault();
          inputRef.current?.focus({ preventScroll: true });
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          if (!drag.current.active) {
            if (Math.abs(e.clientX - drag.current.startX) < TOUCH_SLOP) return;
            drag.current.active = true;
          }
          scrub(e);
        }}
        onPointerUp={(e) => {
          if (!drag.current) return;
          scrub(e);
          const { value } = drag.current;
          drag.current = null;
          if (value !== null) onCommit?.(value);
        }}
        onPointerCancel={() => {
          // 还没开始拖就被拿去滚页面：什么都没变，正在播放的话也不要停
          const wasActive = drag.current?.active;
          drag.current = null;
          if (wasActive) onCancel?.();
        }}
      />
    </>
  );
}
