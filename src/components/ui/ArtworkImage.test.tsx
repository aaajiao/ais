import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ArtworkImage } from './ArtworkImage';

describe('ArtworkImage', () => {
  it('作品图完整显示，不裁切', () => {
    render(<ArtworkImage src="https://example.com/a.jpg" alt="Guard" />);
    const img = screen.getByRole('img', { name: 'Guard' });
    expect(img).toHaveClass('object-contain');
    expect(img).not.toHaveClass('object-cover');
  });

  it('没有图时显示占位图标', () => {
    const { container } = render(<ArtworkImage src={null} alt="Guard" />);
    expect(screen.queryByRole('img', { name: 'Guard' })).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
  });
});
