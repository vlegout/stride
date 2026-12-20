import { useState } from "react";
import { Box, ButtonBase, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { Bar } from "react-chartjs-2";
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Tooltip, Legend } from "chart.js";
import type { WeeklyActivityData, Sport } from "../types";
import {
  chartHeight,
  duration,
  row,
  sportKeys,
  scoreLabels,
  scoreColors,
  weeklyOptions,
  type WeekSelection,
} from "./fitness";

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend);

interface WeeklyMetricsChartsProps extends WeekSelection {
  weeklyRunning: WeeklyActivityData[];
  weeklyCycling: WeeklyActivityData[];
  weeklySwimming: WeeklyActivityData[];
}

export default function WeeklyMetricsCharts({
  weeklyRunning,
  weeklyCycling,
  weeklySwimming,
  selectedWeek,
  onSelectWeek,
}: WeeklyMetricsChartsProps) {
  const [metric, setMetric] = useState<"time" | "distance">("time");
  const [sport, choose] = useState<Sport | null>(null);
  const data = { running: weeklyRunning, cycling: weeklyCycling, swimming: weeklySwimming };
  const dates = [...new Set(Object.values(data).flatMap((rows) => rows.map((w) => w.week_start)))].sort();
  const week = selectedWeek ?? dates[dates.length - 1];
  const format = (value: number) => (metric === "time" ? duration(value) : `${value.toFixed(2)} km`);
  const datasets = sportKeys.map((key) => {
    const values = new Map(data[key].map((w) => [w.week_start, w[metric]]));
    const color = scoreColors[key];
    return {
      label: scoreLabels[key],
      data: dates.map((d) => values.get(d) ?? 0),
      backgroundColor: dates.map((d) => (d === week ? color : `${color}a8`)),
      maxBarThickness: 42,
      hidden: sport !== null && sport !== key,
    };
  });
  return (
    <>
      <Box sx={row}>
        <Typography variant="h6" component="h3">
          Volume
        </Typography>
        <ToggleButtonGroup
          exclusive
          size="small"
          value={metric}
          aria-label="Volume metric"
          onChange={(_, v) => {
            if (v) setMetric(v);
          }}
          sx={{ "& button": { textTransform: "none", px: 1.25, py: 0.5 } }}
        >
          <ToggleButton value="time">Time</ToggleButton>
          <ToggleButton value="distance">Distance</ToggleButton>
        </ToggleButtonGroup>
      </Box>
      <Box sx={{ ...chartHeight, cursor: onSelectWeek ? "pointer" : "auto" }}>
        <Bar
          role="img"
          aria-label={metric === "time" ? "Weekly time by sport" : "Weekly distance by sport"}
          data={{ labels: dates, datasets }}
          options={weeklyOptions(dates, metric === "time" ? "h" : " km", format, onSelectWeek)}
        />
      </Box>
      <Box sx={{ display: "flex", mt: 1, gap: 0.75 }}>
        {sportKeys.map((key, i) => (
          <ButtonBase
            key={key}
            aria-pressed={sport === key}
            onClick={() => choose(sport === key ? null : key)}
            sx={{
              flex: 1,
              minWidth: 0,
              display: "block",
              textAlign: "left",
              p: 0.75,
              borderRadius: 1,
              bgcolor: sport === key ? `${scoreColors[key]}15` : "transparent",
              "&:hover": { bgcolor: "#f5f7fa" },
              "&:focus-visible": { outline: "2px solid #bf4a1b" },
            }}
          >
            <Box component="span" sx={{ display: "flex", gap: 0.75, alignItems: "center", fontSize: 12 }}>
              <Box component="span" sx={{ height: 8, width: 8, borderRadius: "50%", bgcolor: scoreColors[key] }} />
              {scoreLabels[key]}
            </Box>
            <Typography component="span" sx={{ fontSize: { xs: 13, md: 15 }, fontWeight: 600 }}>
              {format(datasets[i].data[dates.indexOf(week)] ?? 0)}
            </Typography>
          </ButtonBase>
        ))}
      </Box>
    </>
  );
}
