import { describe, expect, it } from 'vitest';
import {
  angleBetween,
  breakPolyline,
  chamferPolylines,
  dividePolyline,
  extendPolylineEnd,
  filletPolylines,
  joinPolylines,
  lengthenPolylineEnd,
  measurePolyline,
  polarArrayAngles,
  polylineLength,
  rectangularArrayOffsets,
  regularPolygonPoints,
  segmentAngle,
  editorToCadXY,
} from '../../public/Three/js/DrawingModifyGeometry.mjs';

const p = (x, z) => ({ x, z });
const close = (point, x, z, digits = 6) => {
  expect(point.x).toBeCloseTo(x, digits);
  expect(point.z).toBeCloseTo(z, digits);
};

describe('EXTEND', () => {
  it('extends the picked end to the nearest boundary beyond it', () => {
    const boundaries = [
      [p(10, -5), p(10, 5)],
      [p(20, -5), p(20, 5)],
      [p(-10, -5), p(-10, 5)],
    ];
    const result = extendPolylineEnd([p(0, 0), p(5, 0)], p(4.9, 0), boundaries);
    expect(result.end).toBe('end');
    close(result.points[1], 10, 0);
    close(result.points[0], 0, 0);
    const start = extendPolylineEnd([p(0, 0), p(5, 0)], p(0.2, 0), boundaries);
    close(start.points[0], -10, 0);
  });

  it('ignores boundaries the extension ray misses and reports when none is hit', () => {
    expect(extendPolylineEnd([p(0, 0), p(5, 0)], p(5, 0), [[p(10, 1), p(10, 5)]]).error).toBe(
      'noBoundary',
    );
    expect(
      extendPolylineEnd([p(0, 0), p(1, 0), p(1, 1), p(0, 0)], p(0, 0), []).error,
    ).toBe('closed');
  });

  it('extends only the end segment of a polyline', () => {
    const result = extendPolylineEnd(
      [p(0, 0), p(4, 0), p(4, 4)],
      p(4, 3.9),
      [[p(-10, 9), p(10, 9)]],
    );
    expect(result.points).toHaveLength(3);
    close(result.points[2], 4, 9);
  });
});

describe('FILLET and CHAMFER', () => {
  it('joins two lines at their corner with radius 0 (trim and extend)', () => {
    const result = filletPolylines([p(0, 0), p(8, 0)], p(2, 0), [p(10, 2), p(10, 9)], p(10, 8), 0);
    close(result.first[1], 10, 0);
    close(result.first[0], 0, 0);
    close(result.second[0], 10, 0);
    close(result.second[1], 10, 9);
    expect(result.arc).toBeNull();
  });

  it('trims crossing lines on the picked side and adds a tangent arc', () => {
    // Horizontal line crossing a vertical line at (5, 0).
    const result = filletPolylines([p(0, 0), p(10, 0)], p(1, 0), [p(5, -5), p(5, 5)], p(5, 4), 2);
    close(result.first[0], 0, 0);
    close(result.first[1], 3, 0);
    close(result.second[0], 5, 2);
    close(result.second[1], 5, 5);
    close(result.center, 3, 2);
    for (const point of result.arc) expect(Math.hypot(point.x - 3, point.z - 2)).toBeCloseTo(2, 6);
    close(result.arc[0], 3, 0);
    close(result.arc[result.arc.length - 1], 5, 2);
  });

  it('rejects parallel lines, too-large radius and inner polyline segments', () => {
    expect(filletPolylines([p(0, 0), p(5, 0)], p(1, 0), [p(0, 2), p(5, 2)], p(1, 2), 1).error).toBe(
      'parallel',
    );
    expect(
      filletPolylines([p(0, 0), p(5, 0)], p(1, 0), [p(6, 1), p(6, 9)], p(6, 8), 50).error,
    ).toBe('radiusTooLarge');
    expect(
      filletPolylines(
        [p(0, 0), p(5, 0), p(5, 5), p(9, 5)],
        p(5, 2.5),
        [p(10, 3), p(20, 3)],
        p(15, 3),
        0,
      ).error,
    ).toBe('notEndSegment');
  });

  it('fillets the free end of polylines and keeps their other vertices', () => {
    const result = filletPolylines(
      [p(0, 5), p(0, 0), p(6, 0)],
      p(5, 0),
      [p(9, 9), p(9, 3)],
      p(9, 4),
      1,
    );
    expect(result.first).toHaveLength(3);
    close(result.first[0], 0, 5);
    close(result.first[2], 8, 0);
    close(result.second[1], 9, 1);
  });

  it('bevels with two chamfer distances', () => {
    const result = chamferPolylines([p(0, 0), p(10, 0)], p(1, 0), [p(10, 1), p(10, 10)], p(10, 9), 2, 3);
    close(result.first[1], 8, 0);
    close(result.second[0], 10, 3);
    close(result.bevel[0], 8, 0);
    close(result.bevel[1], 10, 3);
    expect(
      chamferPolylines([p(0, 0), p(10, 0)], p(1, 0), [p(10, 1), p(10, 10)], p(10, 9), 20, 3).error,
    ).toBe('distanceTooLarge');
  });
});

describe('BREAK, JOIN, LENGTHEN', () => {
  it('removes the part between two points of an open polyline', () => {
    const result = breakPolyline([p(0, 0), p(10, 0)], p(3, 0.1), p(6, -0.1));
    expect(result.pieces).toHaveLength(2);
    close(result.pieces[0][1], 3, 0);
    close(result.pieces[1][0], 6, 0);
  });

  it('splits at one point and opens closed loops', () => {
    const split = breakPolyline([p(0, 0), p(4, 0), p(4, 4)], p(4, 1));
    expect(split.pieces).toHaveLength(2);
    expect(polylineLength(split.pieces[0]) + polylineLength(split.pieces[1])).toBeCloseTo(8, 6);
    const square = [p(0, 0), p(4, 0), p(4, 4), p(0, 4), p(0, 0)];
    const opened = breakPolyline(square, p(2, 0), p(4, 2));
    expect(opened.pieces).toHaveLength(1);
    expect(polylineLength(opened.pieces[0])).toBeCloseTo(12, 6);
    close(opened.pieces[0][0], 4, 2);
    close(opened.pieces[0][opened.pieces[0].length - 1], 2, 0);
    expect(breakPolyline([p(0, 0), p(4, 0)], p(0, 0)).error).toBe('atEnd');
  });

  it('joins touching lines in any direction and detects closed results', () => {
    const chains = joinPolylines([
      [p(4, 0), p(4, 4)],
      [p(0, 0), p(4, 0)],
      [p(0, 4), p(4, 4)],
      [p(0, 4), p(0, 0)],
      [p(20, 0), p(30, 0)],
    ]);
    expect(chains).toHaveLength(2);
    expect(chains[0].closed).toBe(true);
    expect(chains[0].points).toHaveLength(5);
    expect([...chains[0].members].sort()).toEqual([0, 1, 2, 3]);
    expect(chains[1].closed).toBe(false);
    expect(chains[1].members).toEqual([4]);
  });

  it('lengthens or shortens the picked end', () => {
    close(lengthenPolylineEnd([p(0, 0), p(5, 0)], p(5, 0), 2).points[1], 7, 0);
    const shorter = lengthenPolylineEnd([p(0, 0), p(5, 0), p(5, 5)], p(0, 0), -7);
    close(shorter.points[0], 5, 2);
    expect(shorter.points).toHaveLength(2);
    expect(lengthenPolylineEnd([p(0, 0), p(5, 0)], p(5, 0), -5).error).toBe('tooShort');
  });
});

describe('DIVIDE, arrays, polygons and inquiry', () => {
  it('divides open and closed polylines into equal parts', () => {
    const open = dividePolyline([p(0, 0), p(6, 0), p(6, 6)], 3);
    expect(open.points).toHaveLength(2);
    close(open.points[0], 4, 0);
    close(open.points[1], 6, 2);
    const loop = dividePolyline([p(0, 0), p(4, 0), p(4, 4), p(0, 4), p(0, 0)], 4);
    expect(loop.points).toHaveLength(4);
    close(loop.points[2], 4, 4);
    expect(dividePolyline([p(0, 0), p(1, 0)], 1).error).toBe('invalid');
    expect(measurePolyline([p(0, 0), p(10, 0)], 3).points).toHaveLength(3);
  });

  it('builds regular polygons through the picked vertex or edge midpoint', () => {
    const hexagon = regularPolygonPoints(p(0, 0), p(10, 0), 6);
    expect(hexagon).toHaveLength(6);
    close(hexagon[0], 10, 0);
    for (const point of hexagon) expect(Math.hypot(point.x, point.z)).toBeCloseTo(10, 6);
    const square = regularPolygonPoints(p(0, 0), p(5, 0), 4, false);
    const middle = { x: (square[0].x + square[3].x) / 2, z: (square[0].z + square[3].z) / 2 };
    close(middle, 5, 0);
    expect(regularPolygonPoints(p(0, 0), p(1, 0), 2)).toBeNull();
  });

  it('spaces polar and rectangular arrays without repeating the source', () => {
    expect(polarArrayAngles(4, 360).map((a) => (a * 180) / Math.PI)).toEqual([90, 180, 270]);
    const partial = polarArrayAngles(3, 90).map((a) => (a * 180) / Math.PI);
    expect(partial[0]).toBeCloseTo(45);
    expect(partial[1]).toBeCloseTo(90);
    expect(polarArrayAngles(1, 360)).toBeNull();
    const grid = rectangularArrayOffsets(2, 3, 10, 20);
    expect(grid).toHaveLength(5);
    expect(grid).toContainEqual({ x: 40, y: 10 });
    expect(rectangularArrayOffsets(1, 1, 1, 1)).toBeNull();
  });

  it('measures angles between picked lines and converts to CAD XY', () => {
    expect(angleBetween(p(0, 0), p(1, 0), p(0, 0), p(0, 1))).toBeCloseTo(90);
    const result = segmentAngle([p(0, 0), p(10, 0)], p(8, 0), [p(0, 0), p(10, 10)], p(8, 8));
    expect(result.degrees).toBeCloseTo(45);
    expect(segmentAngle([p(0, 0), p(1, 0)], p(0.5, 0), [p(0, 1), p(1, 1)], p(0.5, 1)).parallel).toBe(
      true,
    );
    expect(editorToCadXY(p(-3, 4))).toEqual({ x: 3, y: 4 });
  });
});
