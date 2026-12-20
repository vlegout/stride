import { Box, Typography } from "@mui/material";
import { Chart } from "react-chartjs-2";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarController,
  LineController,
  BarElement,
  LineElement,
  PointElement,
  Tooltip,
  Legend,
} from "chart.js";
import type { WeeklyTSS } from "../types";
import { colors } from "../colors";
import { chartHeight, row, summary, weeklyOptions, type WeekSelection } from "./fitness";

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarController,
  LineController,
  BarElement,
  LineElement,
  PointElement,
  Tooltip,
  Legend,
);

interface TSSChartProps extends WeekSelection {
  weeklyTss: WeeklyTSS[];
  history?: WeeklyTSS[];
}

export default function TSSChart({ weeklyTss, history = [], selectedWeek, onSelectWeek }: TSSChartProps) {
  const dates = weeklyTss.map((w) => w.week_start);
  const values = weeklyTss.map((w) => w.total_tss);
  const all = [...history.map((w) => w.total_tss), ...values];
  const average = values.map((_, i) => {
    const end = history.length + i + 1;
    return end < 4 ? null : summary(all.slice(end - 4, end)).average;
  });
  const selected = selectedWeek ?? dates[dates.length - 1];
  const { peak, average: mean } = summary(values);
  const options = weeklyOptions(dates, "", (v) => `${Math.round(v)} TSS`, onSelectWeek);
  options.scales.y.stacked = false;
  return (
    <>
      <Box sx={{ ...row, minHeight: 34 }}>
        <Typography variant="h6" component="h3">
          Training load
        </Typography>
        <Typography variant="caption" sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
          <Box component="span" sx={{ width: 16, height: 2, bgcolor: colors.chart.overall }} />
          4-week average
        </Typography>
      </Box>
      <Box sx={{ ...chartHeight, cursor: onSelectWeek ? "pointer" : "auto" }}>
        <Chart
          type="bar"
          role="img"
          aria-label="Weekly training stress score and four-week average"
          data={{
            labels: dates,
            datasets: [
              {
                type: "bar",
                label: "Weekly load",
                data: values,
                backgroundColor: dates.map((d) => (d === selected ? colors.primary : "#ffb395")),
                order: 2,
                maxBarThickness: 42,
                borderRadius: 3,
              },
              {
                type: "line",
                label: "4-week average",
                data: average,
                borderColor: colors.chart.overall,
                borderWidth: 2,
                pointRadius: dates.length < 15 ? 3 : 0,
                order: 1,
              },
            ],
          }}
          options={options}
        />
      </Box>
      <Box sx={{ ...row, mt: 1.75 }}>
        <Typography variant="body2">
          Peak {Math.round(peak)} · Avg {mean} TSS
        </Typography>
        <Typography variant="body2">4-week avg {average[dates.indexOf(selected)] ?? "—"}</Typography>
      </Box>
      <Typography variant="caption" color="text.secondary">
        Only workouts with a Training Stress Score contribute.
      </Typography>
    </>
  );
}
