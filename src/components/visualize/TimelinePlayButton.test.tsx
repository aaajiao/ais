import { describe, it, expect, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithClient } from '@/test/test-utils';
import { TimelinePlayButton } from './TimelinePlayButton';

describe('TimelinePlayButton', () => {
  it.each([true, false])('点击触发 onToggle（isCompact=%s）', (isCompact) => {
    const onToggle = vi.fn();
    renderWithClient(
      <TimelinePlayButton playing={false} onToggle={onToggle} isCompact={isCompact} />
    );
    const btn = screen.getByRole('button', { name: /播放|Play/ });
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(btn);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])('播放中显示暂停（isCompact=%s）', (isCompact) => {
    renderWithClient(<TimelinePlayButton playing onToggle={vi.fn()} isCompact={isCompact} />);
    expect(screen.getByRole('button', { name: /暂停|Pause/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });
});
