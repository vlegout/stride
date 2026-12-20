import { useRef, useState } from "react";
import { Box, Button, IconButton, Tooltip as MuiTooltip, Typography } from "@mui/material";
import ZoomIn from "@mui/icons-material/ZoomIn";
import ZoomOut from "@mui/icons-material/ZoomOut";
import RestartAlt from "@mui/icons-material/RestartAlt";
import { Line } from "react-chartjs-2";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
  Filler,
} from "chart.js";
import zoomPlugin from "chartjs-plugin-zoom";
import type { FitnessScore } from "../types";
import FitnessOverview from "./FitnessOverview";
import { axis, fullDate, row, scoreColors, scoreKeys, scoreLabels, shortDate, type ScoreKey } from "./fitness";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend, Filler, zoomPlugin);

export default function FitnessScoreChart({
  scores,
  title = "Fitness trend",
}: {
  scores: FitnessScore[];
  title?: string;
}) {
  const chartRef = useRef<ChartJS<"line">>(null);
  const [focus, setFocus] = useState<ScoreKey | null>(null);
  if (!scores.length) return <Typography>No scores in this period.</Typography>;
  const labels = scores.map((s) => s.date);
  const keys = focus ? [focus] : scoreKeys;
  const datasets = keys.map((key) => ({
    label: scoreLabels[key],
    data: scores.map((score) => score[key]),
    borderColor: scoreColors[key],
    backgroundColor: `${scoreColors[key]}10`,
    borderWidth: key === "overall" || focus ? 2.5 : 1.75,
    fill: !!focus || key === "overall",
    pointBackgroundColor: scoreColors[key],
    pointBorderWidth: 0,
    pointRadius: (ctx: { dataIndex: number }) => (ctx.dataIndex === scores.length - 1 ? 3.5 : 0),
    pointHoverRadius: 4,
  }));
  function select(key: ScoreKey | null) {
    chartRef.current?.resetZoom();
    setFocus(key);
  }
  return (
    <>
      <Box sx={row}>
        <Typography variant="h5" component="h2">
          {title}
        </Typography>
        <Box sx={{ display: "flex" }}>
          <MuiTooltip title="Zoom in">
            <IconButton aria-label="Zoom in" onClick={() => chartRef.current?.zoom(1.3)}>
              <ZoomIn fontSize="small" />
            </IconButton>
          </MuiTooltip>
          <MuiTooltip title="Zoom out">
            <IconButton aria-label="Zoom out" onClick={() => chartRef.current?.zoom(0.7)}>
              <ZoomOut fontSize="small" />
            </IconButton>
          </MuiTooltip>
          <MuiTooltip title="Reset zoom">
            <IconButton aria-label="Reset zoom" onClick={() => chartRef.current?.resetZoom()}>
              <RestartAlt fontSize="small" />
            </IconButton>
          </MuiTooltip>
        </Box>
      </Box>
      <Typography variant="body2">
        Change from {fullDate(labels[0])} to {fullDate(labels[labels.length - 1])}
      </Typography>
      <FitnessOverview scores={scores} focus={focus} onFocus={select} />
      <Box sx={{ height: { xs: 195, sm: 265 }, position: "relative" }}>
        <Line
          ref={chartRef}
          aria-label={`${focus ? scoreLabels[focus] : "Combined"} daily fitness scores`}
          role="img"
          data={{ labels, datasets }}
          options={{
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            interaction: { mode: "index", axis: "x", intersect: false },
            plugins: {
              legend: { display: false },
              tooltip: { callbacks: { title: (items) => fullDate(items[0].label) } },
              zoom: {
                limits: { x: { min: "original", max: "original", minRange: Math.min(6, scores.length - 1) } },
                pan: { enabled: true, mode: "x" },
                zoom: { wheel: { enabled: true, modifierKey: "ctrl" }, pinch: { enabled: true }, mode: "x" },
              },
            },
            scales: {
              x: {
                ...axis,
                ticks: {
                  ...axis.ticks,
                  callback(index) {
                    return shortDate(labels[+index], this.max - this.min > 180);
                  },
                },
              },
              y: {
                beginAtZero: true,
                suggestedMax: 1,
                ticks: { precision: 0, maxTicksLimit: 6 },
                grid: { color: "#edf0f4" },
              },
            },
          }}
        />
      </Box>
      <Box sx={{ ...row, mt: 1, minHeight: 32 }}>
        {focus ? (
          <Button size="small" sx={{ color: "#a53b0e", py: 0.5, px: 1 }} onClick={() => select(null)}>
            Show all scores
          </Button>
        ) : (
          <Typography variant="caption" color="text.secondary">
            Select a score above to see its trend.
          </Typography>
        )}
        <Box
          component="details"
          sx={{
            fontSize: 13,
            "&[open]": { flexBasis: "100%" },
            "& summary": { cursor: "pointer", color: "#a53b0e", fontWeight: 600 },
          }}
        >
          <summary>How scoring works</summary>
          <Typography variant="body2" sx={{ mt: 1 }}>
            Stride weights distance, duration and climbing by sport, then adjusts for races and training load. Recent
            workouts count more. Each day includes that day and the previous 42 days. Overall and sport scores are
            rounded down separately and capped at 200.
          </Typography>
        </Box>
      </Box>
    </>
  );
}
