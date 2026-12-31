import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithClient } from '@/test/test-utils';
import { mockElementRect } from '@/test/viewport';
import { TimelineScrubSurface } from './TimelineScrubSurface';

const YEARS = [2010, 2011, 2012, 2013];

function setup() {
  const spies = { onChange: vi.fn(), onCommit: vi.fn(), onCancel: vi.fn() };
  renderWithClient(
    <svg>
      <TimelineScrubSurface
        testId="scrub"
        values={YEARS}
        currentIdx={3}
        width={400}
        height={44}
        pick={(x) => YEARS[Math.min(3, Math.floor(x / 100))]}
        valueText="2013"
        {...spies}
      />
    </svg>
  );
  const el = screen.getByTestId('scrub');
  const fire = (
    type: 'pointerDown' | 'pointerMove' | 'pointerUp' | 'pointerCancel',
    clientX: number,
    pointerType = 'touch'
  ) => fireEvent[type](el, { clientX, clientY: 20, pointerType, pointerId: 1, button: 0 });
  return { ...spies, fire };
}

describe('TimelineScrubSurface', () => {
  beforeEach(() => mockElementRect(400, 44));
  afterEach(() => vi.restoreAllMocks());

  it('手指按下、微动都不改值（可能是要滚页面）；被取消就什么都没发生', () => {
    const { fire, onChange, onCommit, onCancel } = setup();
    fire('pointerDown', 150);
    fire('pointerMove', 154);
    fire('pointerCancel', 154);
    expect(onChange).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('手指横向拖：途中只预览，松手才提交一次', () => {
    const { fire, onChange, onCommit } = setup();
    fire('pointerDown', 350);
    fire('pointerMove', 250);
    fire('pointerMove', 245);
    fire('pointerMove', 50);
    expect(onChange.mock.calls).toEqual([[2012], [2010]]);
    expect(onCommit).not.toHaveBeenCalled();
    fire('pointerUp', 50);
    expect(onCommit.mock.calls).toEqual([[2010]]);
  });

  it('手指点一下：点到哪算哪', () => {
    const { fire, onCommit } = setup();
    fire('pointerDown', 150);
    fire('pointerUp', 150);
    expect(onCommit.mock.calls).toEqual([[2011]]);
  });

  it('鼠标按下立即生效', () => {
    const { fire, onChange } = setup();
    fire('pointerDown', 150, 'mouse');
    expect(onChange.mock.calls).toEqual([[2011]]);
  });

  it('键盘一步就提交', () => {
    const { onChange, onCommit } = setup();
    fireEvent.change(screen.getByRole('slider'), { target: { value: '1' } });
    expect(onChange).toHaveBeenCalledWith(2011);
    expect(onCommit).toHaveBeenCalledWith(2011);
  });
});
