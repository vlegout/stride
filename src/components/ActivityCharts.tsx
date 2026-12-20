import { Box, Chip, Paper, Typography } from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import LineChart from "./LineChart";
import { clock, type ProcessedChartData, hasValidData } from "../utils";
import type { Activity, Effort, TracePoint } from "../types";
import { useAuthStore } from "../store";
import Leaflet from "./Map";
import Mapbox from "./MapMapbox";
import OpenLayers from "./MapOL";
import type { MapComponentProps } from "./MapTypes";

type Coord = [number, number];
function position(point?: TracePoint): Coord | null {
  return point?.lat != null && point.lon != null ? [point.lat, point.lon] : null;
}
export function activityRoute(a: Activity, effort: Effort | null): MapComponentProps | null {
  const trace = a.tracepoints;
  if (!trace?.length || a.sport === "swimming") return null;
  const points: Coord[] = [],
    highlight: Coord[] = [];
  if (effort && effort.start_lat != null && effort.start_lon != null)
    highlight.push([effort.start_lat, effort.start_lon]);
  const start = Date.parse(trace[0].timestamp);
  for (const p of trace) {
    const coord = position(p);
    if (!coord) continue;
    points.push(coord);
    const t = (Date.parse(p.timestamp) - start) / 1000;
    if (effort && t > effort.start && t < effort.end) highlight.push(coord);
  }
  if (effort && effort.end_lat != null && effort.end_lon != null) highlight.push([effort.end_lat, effort.end_lon]);
  if (points.length < 2) return null;
  const lat = points.map((p) => p[0]),
    lon = points.map((p) => p[1]);
  return {
    bounds: [
      [Math.min(...lat), Math.min(...lon)],
      [Math.max(...lat), Math.max(...lon)],
    ],
    points: points as MapComponentProps["points"],
    highlight: highlight.length >= 2 ? highlight : [],
  };
}

interface Props {
  chartData: ProcessedChartData;
  activity?: Activity;
  effort?: Effort | null;
}
const ActivityCharts = ({ chartData, activity, effort = null }: Props) => {
  const { user } = useAuthStore();
  const Provider = user?.map === "openlayers" ? OpenLayers : user?.map === "mapbox" ? Mapbox : Leaflet;
  const route = useMemo(() => (activity ? activityRoute(activity, effort) : null), [activity, effort]);
  const { labels, xUnit = "km", speedData, hrData, altitudeData, cadenceData, powerData, temperatureData } = chartData;
  const timed = xUnit === "min";
  const pace = activity?.sport === "running" || activity?.sport === "swimming";
  const swim = activity?.sport === "swimming";
  const [index, setIndex] = useState<number | null>(null);
  const [zoom, setZoom] = useState<number[] | null>(null);
  const interval = useMemo(
    () =>
      !effort
        ? null
        : timed
          ? [effort.start / 60, effort.end / 60]
          : [effort.start_distance / 1000, effort.end_distance / 1000],
    [effort, timed],
  );
  useEffect(() => {
    if (interval) setZoom(null);
    setIndex(null);
  }, [interval]);
  const speed = useMemo(
    () => (pace ? speedData.map((v) => (v > 0 ? (swim ? 360 : 3600) / v : NaN)) : speedData),
    [pace, swim, speedData],
  );
  const charts = [
    { title: pace ? "Pace" : "Speed", unit: pace ? (swim ? "/100m" : "/km") : "km/h", data: speed, pace },
    { title: "Heart rate", unit: "bpm", data: hrData },
    { title: "Power", unit: "W", data: powerData },
    { title: "Altitude", unit: "m", data: altitudeData },
    { title: "Cadence", unit: "rpm", data: cadenceData },
    { title: "Temperature", unit: "°C", data: temperatureData },
  ].filter((c) => hasValidData(c.data) || c.data.some((v) => v < 0));
  if (activity?.sport === "cycling")
    charts.sort(
      (a, b) =>
        Number(b.title === "Power") - Number(a.title === "Power") ||
        Number(b.title === "Heart rate") - Number(a.title === "Heart rate"),
    );
  const [visible, setVisible] = useState(() => charts.slice(0, 2).map((c) => c.title));
  const cursor = index == null ? null : labels[index];
  if (!route && !charts.length) return null;
  return (
    <Paper variant="outlined" sx={{ p: { xs: 1.5, md: 2.5 }, mb: 3 }}>
      <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1, mb: 2 }}>
        <Typography component="h2" variant="h6" sx={{ mr: "auto" }}>
          Activity analysis
        </Typography>
        {charts.map((c) => (
          <Chip
            key={c.title}
            label={c.title}
            clickable
            aria-pressed={visible.includes(c.title)}
            sx={visible.includes(c.title) ? { "&&": { bgcolor: "#23374b", color: "white" } } : {}}
            onClick={() =>
              setVisible((old) =>
                old.includes(c.title) ? (old.length === 1 ? old : old.filter((t) => t !== c.title)) : [...old, c.title],
              )
            }
          />
        ))}
      </Box>
      <Box
        sx={{
          display: "grid",
          gap: 2,
          gridTemplateColumns: {
            xs: "minmax(0,1fr)",
            md: route && charts.length ? "minmax(0, 4fr) minmax(0, 6fr)" : "minmax(0,1fr)",
          },
        }}
      >
        {route && (
          <Box
            sx={{
              height: { xs: 240, md: 440 },
              overflow: "hidden",
              borderRadius: 1.5,
              position: { md: "sticky" },
              top: 12,
            }}
          >
            <Provider
              {...route}
              cursor={index == null ? null : position(activity?.tracepoints?.[index])}
              height="100%"
              width="100%"
            />
          </Box>
        )}
        {!!charts.length && (
          <Box
            sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 1, minWidth: 0, alignContent: "start" }}
          >
            {charts
              .filter((c) => visible.includes(c.title))
              .map((c) => (
                <LineChart
                  key={c.title}
                  labels={labels}
                  xUnit={xUnit}
                  xAxisLabel={timed ? "Elapsed time (min)" : "Distance (km)"}
                  title={`${c.title} · ${c.unit}`}
                  pace={!!c.pace}
                  unit={c.unit}
                  data={c.data}
                  interval={interval}
                  cursor={cursor}
                  onCursor={setIndex}
                  zoom={zoom}
                  onZoom={setZoom}
                />
              ))}
            <Typography variant="caption" sx={{ minHeight: 22 }}>
              {index != null && cursor != null
                ? [
                    `${cursor.toFixed(2)} ${xUnit}`,
                    ...charts
                      .filter((c) => visible.includes(c.title) && Number.isFinite(c.data[index]))
                      .map((c) => `${c.title} ${c.pace ? clock(c.data[index]) : Math.round(c.data[index])} ${c.unit}`),
                  ].join(" · ")
                : "Tap or hover over a chart to inspect the workout."}
            </Typography>
          </Box>
        )}
      </Box>
    </Paper>
  );
};
export default ActivityCharts;
