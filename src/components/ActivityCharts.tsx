import {
  Box,
  Button,
  Chip,
  Dialog,
  IconButton,
  Paper,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import Fullscreen from "@mui/icons-material/Fullscreen";
import FullscreenExit from "@mui/icons-material/FullscreenExit";
import Terrain from "@mui/icons-material/Terrain";
import { useEffect, useMemo, useState } from "react";
import LineChart from "./LineChart";
import { clock, type ProcessedChartData, hasValidData } from "../utils";
import type { Activity, TracePoint } from "../types";
import { useAuthStore } from "../store";
import Leaflet from "./Map";
import Mapbox from "./MapMapbox";
import OpenLayers from "./MapOL";
import type { MapComponentProps } from "./MapTypes";
import { elapsed, interpolate, smooth, type Selection, type Interval } from "./activityAnalysis";
import { panel, row } from "./fitness";

type Coord = [number, number];
function position(point?: TracePoint): Coord | null {
  return point?.lat != null && point.lon != null ? [point.lat, point.lon] : null;
}
export function activityRoute(a: Activity, intervals: Interval[] = []): MapComponentProps | null {
  const trace = a.tracepoints;
  if (!trace?.length || a.sport === "swimming") return null;
  const times = elapsed(trace);
  const points: Coord[] = [],
    seconds: number[] = [];
  trace.forEach((p, i) => {
    const point = position(p);
    if (point) {
      points.push(point);
      seconds.push(times[i]);
    }
  });
  if (points.length < 2) return null;
  const lat = points.map((p) => p[0]),
    lon = points.map((p) => p[1]);
  const at = (t: number): Coord => [interpolate(seconds, lat, t), interpolate(seconds, lon, t)];
  const highlight = intervals.map((r) => {
    const start: Coord = r.start_lat != null && r.start_lon != null ? [r.start_lat, r.start_lon] : at(r.start);
    const end: Coord = r.end_lat != null && r.end_lon != null ? [r.end_lat, r.end_lon] : at(r.end);
    return [start, ...points.filter((_, i) => seconds[i] > r.start && seconds[i] < r.end), end];
  });
  return {
    bounds: [
      [Math.min(...lat), Math.min(...lon)],
      [Math.max(...lat), Math.max(...lon)],
    ],
    points: points as MapComponentProps["points"],
    highlight,
  };
}

interface Props {
  chartData: ProcessedChartData;
  activity?: Activity;
  selection?: Selection | null;
  onClear?: () => void;
}

function series(chart: ProcessedChartData, activity: Activity | undefined, times: number[], smoothing: number) {
  const pace = activity?.sport === "running" || activity?.sport === "swimming";
  const swim = activity?.sport === "swimming";
  const convert = (v: number) => (pace ? (v > 0 ? (swim ? 360 : 3600) / v : NaN) : v);
  const speed = chart.speedData.map(convert);
  const metrics = [
    {
      title: pace ? "Pace" : "Speed",
      unit: pace ? (swim ? "/100 m" : "/km") : "km/h",
      data: speed,
      pace,
      color: "#2869ac",
      avg: convert(activity?.avg_speed ?? NaN),
    },
    {
      title: "Heart rate",
      unit: "bpm",
      data: chart.hrData.map((v) => (v > 0 ? v : NaN)),
      color: "#c44254",
      avg: activity?.avg_heart_rate,
    },
    { title: "Power", unit: "W", data: chart.powerData, color: "#7650b0", avg: activity?.avg_power },
    { title: "Altitude", unit: "m", data: chart.altitudeData.map((v) => (v === -500 ? NaN : v)), color: "#407765" },
    { title: "Cadence", unit: "rpm", data: chart.cadenceData, color: "#a45919", avg: activity?.avg_cadence },
    { title: "Temperature", unit: "°C", data: chart.temperatureData, color: "#117982", avg: activity?.avg_temperature },
  ].filter((c) => hasValidData(c.data) || c.data.some((v) => v < 0));
  if (activity?.sport === "cycling")
    metrics.sort(
      (a, b) =>
        Number(b.title === "Power") - Number(a.title === "Power") ||
        Number(b.title === "Heart rate") - Number(a.title === "Heart rate"),
    );
  return metrics.map((c) => {
    const measured = c.data.filter(Number.isFinite);
    const average =
      c.avg != null && Number.isFinite(c.avg) ? c.avg : measured.reduce((a, b) => a + b, 0) / measured.length;
    return {
      ...c,
      average,
      data:
        c.data === speed ? smooth(chart.speedData, times, smoothing).map(convert) : smooth(c.data, times, smoothing),
    };
  });
}

export default function ActivityCharts({ chartData, activity, selection, onClear }: Props) {
  const { user } = useAuthStore();
  const Provider = user?.map === "openlayers" ? OpenLayers : user?.map === "mapbox" ? Mapbox : Leaflet;
  const route = useMemo(() => (activity ? activityRoute(activity, selection?.intervals) : null), [activity, selection]);
  const times = useMemo(() => elapsed(activity?.tracepoints ?? []), [activity]);
  const [timeAxis, setTimeAxis] = useState(false);
  const timeOnly = chartData.xUnit === "min";
  const timed = timeOnly || timeAxis;
  const labels = useMemo(() => (timeAxis ? times.map((t) => t / 60) : chartData.labels), [timeAxis, times, chartData]);
  const [index, setIndex] = useState<number | null>(null);
  const [zoom, setZoom] = useState<number[] | null>(null);
  const [smoothing, setSmoothing] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [terrain, setTerrain] = useState(false);
  const charts = useMemo(() => series(chartData, activity, times, smoothing), [chartData, activity, times, smoothing]);
  const [visible, setVisible] = useState(() => charts.slice(0, 2).map((c) => c.title));
  const active = charts.filter((c) => visible.includes(c.title));
  const altitude = charts.find((c) => c.title === "Altitude");
  const intervals = useMemo(
    () =>
      selection?.intervals.map((r) =>
        timed ? [r.start / 60, r.end / 60] : [r.start_distance / 1000, r.end_distance / 1000],
      ),
    [selection, timed],
  );
  useEffect(() => {
    const metric = selection?.metric;
    if (metric) setVisible((old) => (old.includes(metric) ? old : [...old, metric]));
    setZoom(null);
    setIndex(null);
  }, [selection]);
  const details = (i: number) => [
    ...(timeAxis ? [`${chartData.labels[i].toFixed(2)} km`] : !timed && times.length ? [clock(times[i])] : []),
    ...active.map((c) => {
      const v = c.data[i];
      const value = Number.isFinite(v) ? `${c.pace ? clock(v) : v.toFixed(c.unit === "km/h" ? 1 : 0)} ${c.unit}` : "—";
      return `${c.title}   ${value}`;
    }),
  ];
  if (!route && !charts.length) return null;
  const content = (
    <Paper
      component="section"
      aria-label="Activity analysis"
      variant="outlined"
      sx={{ ...panel, mb: expanded ? 0 : 2, ...(expanded && { minHeight: "100%", border: 0, borderRadius: 0 }) }}
    >
      <Box sx={{ ...row, mb: 1 }}>
        <Typography component="h2" variant="h6" sx={{ mr: "auto" }}>
          Activity analysis
        </Typography>
        {zoom && (
          <Button size="small" onClick={() => setZoom(null)}>
            Reset zoom
          </Button>
        )}
        {altitude && active.some((c) => c.pace || c.title === "Heart rate" || c.title === "Speed") && (
          <ToggleButton
            size="small"
            sx={{ border: 0, color: "text.secondary" }}
            value="elevation"
            selected={terrain}
            title="Elevation overlay"
            onClick={() => setTerrain(!terrain)}
          >
            <Terrain fontSize="small" />
          </ToggleButton>
        )}
        <IconButton
          title={expanded ? "Exit fullscreen" : "Fullscreen"}
          onClick={() => {
            setIndex(null);
            setExpanded(!expanded);
          }}
        >
          {expanded ? <FullscreenExit /> : <Fullscreen />}
        </IconButton>
      </Box>
      {!!charts.length && (
        <Box
          sx={{
            ...row,
            mb: 2,
            "& .MuiToggleButton-root": { textTransform: "none", px: { xs: 0.85, sm: 1.2 }, py: 0.65, fontSize: 13 },
          }}
        >
          <Box
            sx={{
              display: "flex",
              gap: { xs: 0.5, sm: 0.75 },
              flexWrap: "wrap",
              "& .MuiChip-label": { px: { xs: 0.75, sm: 1.5 }, fontSize: { xs: 12, sm: 13 } },
            }}
          >
            {charts.map((c) => (
              <Chip
                key={c.title}
                label={c.title}
                clickable
                aria-pressed={visible.includes(c.title)}
                sx={visible.includes(c.title) ? { "&&": { bgcolor: c.color, color: "white" } } : {}}
                onClick={() =>
                  setVisible((old) =>
                    old.includes(c.title)
                      ? old.length === 1
                        ? old
                        : old.filter((t) => t !== c.title)
                      : [...old, c.title],
                  )
                }
              />
            ))}
          </Box>
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
            {!timeOnly && times.length > 1 && (
              <ToggleButtonGroup
                exclusive
                size="small"
                value={timed ? "time" : "distance"}
                aria-label="Horizontal axis"
                onChange={(_, v) => {
                  if (v) {
                    setTimeAxis(v === "time");
                    setZoom(null);
                    setIndex(null);
                  }
                }}
              >
                <ToggleButton value="distance">Distance</ToggleButton>
                <ToggleButton value="time">Time</ToggleButton>
              </ToggleButtonGroup>
            )}
            {times.length > 1 && (
              <ToggleButtonGroup
                exclusive
                size="small"
                value={smoothing}
                aria-label="Smoothing"
                title="Moving average over the preceding seconds"
                onChange={(_, v) => {
                  if (v != null) setSmoothing(v);
                }}
              >
                {[0, 10, 30, 60].map((n) => (
                  <ToggleButton key={n} value={n}>
                    {n ? `${n}s` : "Raw"}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            )}
          </Box>
        </Box>
      )}
      {selection && (
        <Box sx={{ ...row, mb: 1.5, bgcolor: "#fff1e9", px: 1.5, py: 0.5, borderRadius: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {selection.label}
            {selection.metric ? " · Sampled intervals" : ""}
          </Typography>
          <Button size="small" sx={{ color: "#a53b0e" }} onClick={onClear}>
            Clear highlight
          </Button>
        </Box>
      )}
      <Box
        sx={{
          display: "grid",
          gap: 2.5,
          gridTemplateColumns: {
            xs: "minmax(0,1fr)",
            md: route && charts.length ? "minmax(0, 4fr) minmax(0, 6fr)" : "minmax(0,1fr)",
          },
        }}
      >
        {route && (
          <Box
            sx={{
              height: { xs: 220, md: expanded ? "74vh" : active.length === 1 ? 260 : 450 },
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
            sx={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 1, minWidth: 0, alignContent: "start" }}
          >
            {active.map((c, i) => (
              <LineChart
                key={c.title}
                labels={labels}
                xUnit={timed ? "min" : "km"}
                xAxisLabel={i === active.length - 1 ? (timed ? "Elapsed time" : "Distance (km)") : undefined}
                title={`${c.title} · ${c.unit}`}
                unit={c.unit}
                color={c.color}
                pace={c.pace}
                data={c.data}
                average={c.average}
                elevation={
                  terrain && (c.pace || c.title === "Heart rate" || c.title === "Speed") ? altitude?.data : undefined
                }
                details={details}
                expanded={expanded}
                intervals={intervals}
                cursor={index == null ? null : labels[index]}
                onCursor={setIndex}
                zoom={zoom}
                onZoom={setZoom}
              />
            ))}
            <Typography variant="caption" color="text.secondary">
              Tap or hover to inspect · Pinch or Shift + scroll to zoom
            </Typography>
          </Box>
        )}
      </Box>
    </Paper>
  );
  return expanded ? (
    <Dialog fullScreen open aria-label="Expanded activity analysis" onClose={() => setExpanded(false)}>
      {content}
    </Dialog>
  ) : (
    content
  );
}
