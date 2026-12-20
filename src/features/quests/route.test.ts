import { describe, expect, it } from 'vitest';
import { routeLength, routeOrder } from './route';

describe('routeOrder', () => {
  it('visits the nearest unvisited marker next', () => {
    const r = routeOrder([{ id: 1, x: 0, y: 0 }, { id: 2, x: 10, y: 0 }, { id: 3, x: 1, y: 0 }, { id: 4, x: 3, y: 4 }]);
    expect(r.map((s) => s.marker.id)).toEqual([1, 3, 4, 2]);
    expect(r[0].distance).toBe(0);
    expect(routeLength(r)).toBeCloseTo(1 + Math.hypot(2, 4) + Math.hypot(7, 4));
  });
  it('handles empty input', () => {
    expect(routeOrder([])).toEqual([]);
  });
});
