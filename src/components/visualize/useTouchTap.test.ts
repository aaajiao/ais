import { describe, expect, it } from 'vitest';
import { nearestTargets } from './useTouchTap';

describe('nearestTargets', () => {
  const dots = [
    { id: 'big', x: 100, y: 100, r: 20 },
    { id: 'small', x: 112, y: 100, r: 4 },
    { id: 'far', x: 200, y: 100, r: 4 },
  ];
  const ids = (x: number, y: number, slop?: number) =>
    nearestTargets(dots, x, y, slop).map((d) => d.id);

  it('一个指头够得着的才算，按离边缘的距离排', () => {
    expect(ids(210, 100)).toEqual(['far']);
    expect(ids(160, 100)).toEqual([]);
  });

  it('叠在一起时圆心最近的排前面，另一个跟在后面可以轮换', () => {
    expect(ids(112, 100)).toEqual(['small', 'big']);
    expect(ids(98, 100)).toEqual(['big', 'small']);
  });

  it('可以收窄范围', () => {
    expect(ids(210, 100, 2)).toEqual([]);
  });
});
