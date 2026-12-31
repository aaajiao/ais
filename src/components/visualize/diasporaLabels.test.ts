import { describe, expect, it } from 'vitest';
import { placeLabels, type LabelRequest, type PlaceLabelsOptions } from './diasporaLabels';

const OPTIONS: PlaceLabelsOptions = { width: 400, height: 300, fontSize: 10, lineHeight: 12 };
const node = (key: string, x: number, y: number, extra: Partial<LabelRequest> = {}) => ({
  key,
  x,
  y,
  r: 10,
  lines: ['ABCDEFGH'], // 48px
  priority: 1,
  ...extra,
});

describe('placeLabels', () => {
  it('朝外放：右半边在节点右侧，左半边在左侧', () => {
    const placed = placeLabels([node('r', 300, 100), node('l', 100, 100)], OPTIONS);
    expect(placed.get('r')).toMatchObject({ anchor: 'start', x: 314 });
    expect(placed.get('l')).toMatchObject({ anchor: 'end', x: 86 });
  });

  it('外侧出界时换到内侧；两边都放不下就不画', () => {
    expect(placeLabels([node('edge', 380, 100)], OPTIONS).get('edge')?.anchor).toBe('end');
    expect(
      placeLabels([node('long', 200, 100, { lines: ['A'.repeat(60)] })], OPTIONS).size
    ).toBe(0);
  });

  it('挤在一起时重要的先放，放大拉开后都能放', () => {
    // 两个节点上下只差 4px，标签左右各一边之后第三个没地方
    const crowded = [
      node('minor', 250, 104, { priority: 1 }),
      node('mid', 250, 102, { priority: 2 }),
      node('major', 250, 100, { priority: 3 }),
    ];
    expect([...placeLabels(crowded, OPTIONS).keys()]).toEqual(['major', 'mid']);
    const zoomed = crowded.map((n, i) => ({ ...n, y: 60 + i * 60 }));
    expect(placeLabels(zoomed, OPTIONS).size).toBe(3);
  });

  it('正在看的节点一定有名字', () => {
    const placed = placeLabels(
      [
        node('a', 250, 100, { priority: 3 }),
        node('b', 250, 101, { priority: 2 }),
        node('picked', 250, 102, { priority: 0, forced: true }),
      ],
      OPTIONS
    );
    expect(placed.has('picked')).toBe(true);
  });

  it('不压别的节点；允许时可以压浅色的', () => {
    const obstacles = [
      { key: 'x', x: 330, y: 100, r: 8, soft: true },
      { key: 'y', x: 260, y: 100, r: 8, soft: true },
    ];
    const request = [node('n', 300, 100)];
    expect(placeLabels(request, { ...OPTIONS, obstacles }).size).toBe(0);
    expect(placeLabels(request, { ...OPTIONS, obstacles, allowOverSoft: true }).size).toBe(1);
  });

  it('画面外的节点不占位置', () => {
    expect(placeLabels([node('gone', -50, 100)], OPTIONS).size).toBe(0);
  });
});
