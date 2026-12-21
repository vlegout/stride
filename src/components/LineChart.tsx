import { useRef, useEffect, memo, useState, useMemo } from "react";
import {
  type ChartOptions,
  Chart,
  type Plugin,
  Filler,
  LinearScale,
  LineElement,
  PointElement,
  type ScriptableContext,
} from "chart.js";
import { Line } from "react-chartjs-2";
import zoomPlugin from "chartjs-plugin-zoom";
import { Box, Button, Typography } from "@mui/material";
import { clock } from "../utils";
import { chartBounds } from "./activityAnalysis";

Chart.register(zoomPlugin, Filler, LinearScale, LineElement, PointElement);

interface LineChartProps {
  labels: number[];
  data: number[];
  title?: string;
  xAxisLabel?: string | undefined;
  xUnit?: string;
  yAxisLabel?: string;
  unit?: string;
  intervals?: number[][] | undefined;
  cursor?: number | null;
  onCursor?: (index: number | null) => void;
  zoom?: number[] | null;
  onZoom?: (range: number[] | null) => void;
  pace?: boolean | undefined;
  color?: string;
  average?: number;
  elevation?: number[] | undefined;
  details?: (index: number) => string[];
  expanded?: boolean;
}

function LineChart({
  labels,
  data,
  title,
  xAxisLabel,
  xUnit = "km",
  yAxisLabel,
  unit,
  intervals,
  cursor,
  onCursor,
  zoom,
  onZoom,
  pace,
  color = "#2869ac",
  average,
  elevation,
  details,
  expanded,
}: LineChartProps) {
  const chartRef = useRef<Chart<"line">>(null);
  const overlay = useRef({ intervals, cursor, average });
  useEffect(() => {
    overlay.current = { intervals, cursor, average };
    chartRef.current?.draw();
  }, [intervals, cursor, average]);
  const guides: Plugin<"line"> = {
    id: "activityGuides",
    afterDatasetsDraw({ ctx, scales: { x, y }, chartArea: { top, bottom, left, right } }) {
      const { intervals, cursor, average } = overlay.current;
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, right - left, bottom - top);
      ctx.clip();
      for (const [start, end] of intervals ?? []) {
        const a = x.getPixelForValue(start),
          b = x.getPixelForValue(end);
        ctx.fillStyle = "rgba(255,107,53,.22)";
        ctx.fillRect(a, top, Math.max(3, b - a), bottom - top);
        ctx.fillStyle = "#d94b10";
        for (const pos of [a, b]) ctx.fillRect(pos - 1, top, 2, bottom - top);
      }
      if (average != null) {
        const pos = y.getPixelForValue(average);
        ctx.strokeStyle = "#526579";
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(left, pos);
        ctx.lineTo(right, pos);
        ctx.stroke();
      }
      if (cursor != null) {
        ctx.fillStyle = "#192b3a";
        ctx.fillRect(x.getPixelForValue(cursor) - 1, top, 2, bottom - top);
      }
      ctx.restore();
    },
  };
  const [full, setFull] = useState(false);
  const bounds = useMemo(() => chartBounds(data, labels, zoom, pace, full), [data, labels, zoom, pace, full]);
  const inspect = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const chart = chartRef.current;
    if (!chart || !onCursor) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = chart.scales.x.getValueForPixel(((event.clientX - rect.left) * chart.width) / rect.width);
    if (x == null || !labels.length) return;
    const nearest = labels.reduce((best, value, i) => (Math.abs(value - x) < Math.abs(labels[best] - x) ? i : best), 0);
    onCursor(nearest);
  };
  const maximum = Math.max(...labels, ...(intervals ?? []).map((r) => r[1]), 0.01);
  const format = (v: number) => (pace ? clock(v) : v.toFixed(unit === "km/h" ? 1 : 0));
  const syncZoom = ({ chart }: { chart: Chart }) => onZoom?.([chart.scales.x.min, chart.scales.x.max]);
  const options: ChartOptions<"line"> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { axis: "x", mode: "index", intersect: false },
    scales: {
      x: {
        type: "linear",
        min: zoom?.[0] ?? 0,
        max: zoom?.[1] ?? maximum,
        grid: { display: false },
        border: { display: false },
        ticks: {
          maxTicksLimit: 7,
          maxRotation: 0,
          font: { size: 11 },
          callback: (value) => (xUnit === "min" ? clock(Number(value) * 60) : Number(Number(value).toFixed(2))),
        },
        title: { display: !!xAxisLabel, text: xAxisLabel ?? "", font: { size: 11 } },
      },
      y: {
        reverse: !!pace,
        min: bounds.min,
        max: bounds.max,
        afterFit: (axis) => {
          axis.width = yAxisLabel ? 70 : 48;
        },
        grid: { color: "#e9eef2" },
        border: { display: false },
        ticks: {
          maxTicksLimit: 5,
          font: { size: 11 },
          precision: 0,
          ...(pace && { callback: (value) => clock(Number(value)) }),
        },
        title: { display: !!yAxisLabel, text: yAxisLabel ?? "" },
      },
      yTerrain: { type: "linear", display: false, grace: "15%" },
    },
    elements: { point: { radius: 0, hoverRadius: 3 }, line: { borderJoinStyle: "round" } },
    plugins: {
      legend: { display: false },
      tooltip: {
        filter: (item) => item.datasetIndex === 0,
        displayColors: false,
        backgroundColor: "#203548",
        padding: 10,
        callbacks: {
          title: (items) => {
            const i = items[0]?.dataIndex;
            return i == null ? "" : xUnit === "min" ? clock(labels[i] * 60) : `${labels[i].toFixed(2)} ${xUnit}`;
          },
          label: (item) => details?.(item.dataIndex) ?? `${format(item.raw as number)} ${unit ?? ""}`,
        },
      },
      zoom: {
        limits: { x: { min: 0, max: maximum, minRange: maximum / 100 } },
        pan: { enabled: true, mode: "x", onPanComplete: syncZoom },
        zoom: {
          onZoomComplete: syncZoom,
          wheel: { enabled: true, modifierKey: "shift" },
          pinch: { enabled: true },
          mode: "x",
        },
      },
    },
  };
  const lineData = useMemo(
    () => ({
      labels,
      datasets: [
        {
          label: title,
          data,
          borderWidth: 2,
          borderColor: color,
          fill: pace ? "end" : "start",
          yAxisID: "y",
          backgroundColor: ({ chart: { ctx, chartArea } }: ScriptableContext<"line">) => {
            if (!chartArea) return "transparent";
            const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
            gradient.addColorStop(0, `${color}46`);
            gradient.addColorStop(1, `${color}06`);
            return gradient;
          },
        },
        ...(elevation
          ? [
              {
                label: "Elevation",
                data: elevation,
                borderWidth: 1,
                borderColor: "#bac4ca",
                backgroundColor: "#82939f28",
                fill: "start",
                yAxisID: "yTerrain",
                pointHoverRadius: 0,
                order: 2,
              },
            ]
          : []),
      ],
    }),
    [labels, data, title, pace, color, elevation],
  );
  return (
    <Box sx={{ minWidth: 0 }}>
      <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 0.75, mb: 0.25, minHeight: 32 }}>
        <Typography variant="subtitle2" sx={{ fontSize: { xs: 13, sm: 14 }, fontWeight: 600, mr: "auto", color }}>
          {title}
        </Typography>
        {(bounds.clipped || full) && (
          <Button
            size="small"
            sx={{ fontSize: 12, px: 0.5, minWidth: 0, color: "#496078" }}
            onClick={() => setFull((v) => !v)}
          >
            {full ? "Auto scale" : "Full scale"}
          </Button>
        )}
        {average != null && (
          <Typography variant="caption" sx={{ display: "flex", alignItems: "center", gap: 0.6 }}>
            <Box component="span" sx={{ width: 12, borderTop: "1px dashed #526579" }} />
            Avg {format(average)}{" "}
            <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
              {unit}
            </Box>
          </Typography>
        )}
      </Box>
      <Box
        sx={{
          position: "relative",
          height: expanded ? "clamp(210px, 35vh, 500px)" : { xs: 154, md: 187 },
          touchAction: "pan-y",
        }}
      >
        <Line
          ref={chartRef}
          data={lineData}
          options={options}
          plugins={[guides]}
          onPointerDown={inspect}
          onPointerMove={inspect}
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse") onCursor?.(null);
          }}
          role="img"
          aria-label={title ?? "Activity data chart"}
        />
      </Box>
    </Box>
  );
}

export default memo(LineChart);
