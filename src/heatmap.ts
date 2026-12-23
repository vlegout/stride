import { DateTime } from "luxon";
import type { HeatmapPolyline } from "./types";

export type Point = [number, number];
export const sportColors = { running: "#e65325", cycling: "#246bc1" };

export function dateWindow(period: string, from: string, to: string, today: DateTime) {
  let start: DateTime | null = null;
  let end: DateTime | null = null;
  const day = today.startOf("day");
  if (period === "30d" || period === "90d") {
    start = day.minus({ days: period === "30d" ? 29 : 89 });
    end = day.plus({ days: 1 });
  } else if (period === "year") {
    start = day.startOf("year");
    end = day.plus({ days: 1 });
  } else if (/^\d{4}$/.test(period)) {
    start = day.set({ year: Number(period), month: 1, day: 1 });
    end = start.plus({ years: 1 });
  } else if (period === "custom") {
    const parse = (s: string) => DateTime.fromISO(s, { zone: today.zone }).startOf("day");
    if (from) start = parse(from);
    if (to) end = parse(to).plus({ days: 1 });
  }
  const min = start?.toSeconds() ?? -Infinity;
  const max = end?.toSeconds() ?? Infinity;
  return { min, max, valid: min < max };
}

// Count the zoom-14 Web Mercator tiles crossed by each simplified segment.
// Walk grid boundaries so long straight sections count even without a sample inside.
const gridSize = 2 ** 14;
function project([lat, lon]: Point): Point {
  const phi = (Math.max(-85.05112878, Math.min(85.05112878, lat)) * Math.PI) / 180;
  const clamp = (n: number) => Math.max(0, Math.min(gridSize - 1e-8, n));
  return [clamp(((lon + 180) / 360) * gridSize), clamp(((1 - Math.asinh(Math.tan(phi)) / Math.PI) / 2) * gridSize)];
}

function traceTiles(tiles: Set<number>, coordinates: Point[]) {
  let last: Point | undefined;
  for (const point of coordinates) {
    const target = project(point);
    const [x0, y0] = last ?? target;
    last = target;
    let x = Math.floor(x0),
      y = Math.floor(y0);
    const endX = Math.floor(target[0]),
      endY = Math.floor(target[1]);
    const dx = target[0] - x0,
      dy = target[1] - y0;
    tiles.add(y * gridSize + x);
    while (x !== endX || y !== endY) {
      const tx = x === endX ? Infinity : (x + (dx > 0 ? 1 : 0) - x0) / dx;
      const ty = y === endY ? Infinity : (y + (dy > 0 ? 1 : 0) - y0) / dy;
      if (tx <= ty) x += Math.sign(dx);
      if (ty <= tx) y += Math.sign(dy);
      tiles.add(y * gridSize + x);
    }
  }
}

export function routeStats(lines: HeatmapPolyline[]) {
  const seen = new Set<string>(),
    countries = new Set<string>(),
    tiles = new Set<number>();
  let distance = 0;
  for (const line of lines) {
    traceTiles(tiles, line.coordinates);
    if (seen.has(line.activity_id)) continue;
    seen.add(line.activity_id);
    distance += line.total_distance;
    if (line.country?.trim()) countries.add(line.country.trim());
  }
  return { activities: seen.size, distance, countries: countries.size, tiles: tiles.size };
}

// Use the busiest neighbourhood of starts so a holiday route doesn't zoom out the whole map.
export function localRoutes(lines: HeatmapPolyline[]) {
  const starts = lines.filter((line) => line.segment === 0);
  const bins = new Map<string, number>();
  let best = 0,
    homeX = 0,
    homeY = 0;
  for (const line of starts) {
    const [lat, lon] = line.coordinates[0];
    const x = Math.floor(lon * 5),
      y = Math.floor(lat * 5);
    for (let i = x - 1; i <= x + 1; i++)
      for (let j = y - 1; j <= y + 1; j++) {
        const key = `${i},${j}`;
        const count = (bins.get(key) ?? 0) + 1;
        bins.set(key, count);
        if (count > best) {
          best = count;
          homeX = i;
          homeY = j;
        }
      }
  }
  const nearby = new Set(
    starts
      .filter((line) => {
        const [lat, lon] = line.coordinates[0];
        return Math.abs(Math.floor(lon * 5) - homeX) <= 1 && Math.abs(Math.floor(lat * 5) - homeY) <= 1;
      })
      .map((line) => line.activity_id),
  );
  return best < 2 ? lines : lines.filter((line) => nearby.has(line.activity_id));
}
