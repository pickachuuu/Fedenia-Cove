/*
 * Adapted from Bklit UI's sparkline-geometry.ts for a fixed 0–100% domain.
 * https://ui.bklit.com/r/sparkline.json
 *
 * MIT License
 * Copyright (c) 2026 uixmat
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import { area, curveMonotoneX, line } from 'd3-shape';

type SparklinePoint = { x: number; y: number };

const isDefined = (point: SparklinePoint) => Number.isFinite(point.y);

export function sparklinePaths(values: readonly (number | null)[]) {
  const band = 700 / values.length;
  const points = values.map((value, index) => ({
    x: band * (index + 0.5),
    y: value === null ? Number.NaN : 100 - value,
  }));

  const linePath = line<SparklinePoint>()
    .defined(isDefined)
    .x((point) => point.x)
    .y((point) => point.y)
    .curve(curveMonotoneX)(points);
  const areaPath = area<SparklinePoint>()
    .defined(isDefined)
    .x((point) => point.x)
    .y0(100)
    .y1((point) => point.y)
    .curve(curveMonotoneX)(points);

  return { linePath: linePath ?? '', areaPath: areaPath ?? '' };
}
