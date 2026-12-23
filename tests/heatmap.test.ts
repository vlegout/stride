import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";
import { dateWindow, localRoutes, routeStats, type Point } from "../src/heatmap";
import type { HeatmapPolyline } from "../src/types";

function line(id: string, coordinates: Point[], segment = 0): HeatmapPolyline {
  return {
    activity_id: id,
    segment,
    coordinates,
    sport: "running",
    country: "France",
    total_distance: 5000,
    start_time: 1,
  };
}

describe("Heatmap", () => {
  const now = DateTime.fromISO("2024-04-04T15:00", { zone: "Europe/Paris" });
  const seconds = (s: string) => Date.parse(s) / 1000;
  it("uses whole local days for presets, including the current day", () => {
    expect(dateWindow("30d", "", "", now)).toMatchObject({
      min: seconds("2024-03-06T00:00+01:00"),
      max: seconds("2024-04-05T00:00+02:00"),
    });
    expect(dateWindow("90d", "", "", now).min).toBe(seconds("2024-01-06T00:00+01:00"));
    expect(dateWindow("year", "", "", now).min).toBe(seconds("2024-01-01T00:00+01:00"));
    expect(dateWindow("2023", "", "", now)).toMatchObject({
      min: seconds("2023-01-01T00:00+01:00"),
      max: seconds("2024-01-01T00:00+01:00"),
    });
    expect(dateWindow("all", "", "", now)).toMatchObject({ min: -Infinity, max: Infinity });
  });
  it("handles both DST boundaries, one-sided dates and reversed ranges", () => {
    for (const [date, hours] of [
      ["2024-03-31", 23],
      ["2024-10-27", 25],
    ] as const) {
      const { min, max } = dateWindow("custom", date, date, now);
      expect(max - min).toBe(hours * 3600);
    }
    expect(dateWindow("custom", "2024-01-01", "", now).max).toBe(Infinity);
    expect(dateWindow("custom", "2024-04-04", "2024-03-01", now).valid).toBe(false);
  });
  it("deduplicates activities, countries and tiles and never fills a GPS gap", () => {
    const lines = [
      line("one", [
        [0, 0],
        [0, 0.05],
      ]),
      line(
        "one",
        [
          [0, 0.22],
          [0, 0.221],
        ],
        1,
      ),
      line("two", [
        [0, 0.05],
        [0, 0],
      ]),
      {
        ...line("three", [
          [0, 0],
          [0, 0.001],
        ]),
        country: null,
      },
    ];
    expect(routeStats(lines)).toEqual({ activities: 3, distance: 15000, countries: 1, tiles: 4 });
    expect(
      routeStats([
        line("a", [
          [0.05, 0.001],
          [-0.05, 0.001],
        ]),
      ]).tiles,
    ).toBe(6);
    expect(routeStats([])).toEqual({ activities: 0, distance: 0, countries: 0, tiles: 0 });
  });
  it("fits the main cluster including all segments, with a fallback for scattered starts", () => {
    const a = line("a", [
      [47.2, -1.55],
      [47.21, -1.56],
    ]);
    const b = line("b", [
      [47.19, -1.56],
      [47.21, -1.56],
    ]);
    const other = line("c", [
      [42, 1],
      [42, 1.1],
    ]);
    const extra = line(
      "a",
      [
        [47.21, -1.57],
        [47.22, -1.58],
      ],
      1,
    );
    expect(localRoutes([other, a, b, extra])).toEqual([a, b, extra]);
    expect(localRoutes([other, a])).toEqual([other, a]);
  });
});
