import { useState } from "react";
import { Box, MenuItem, Select, Typography } from "@mui/material";
import { Bar } from "react-chartjs-2";
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Tooltip, Legend } from "chart.js";
import type { WeeklyZoneData } from "../types";
import { colors } from "../colors";
import { chartHeight, duration, fullDate, row, weeklyOptions, type WeekSelection } from "./fitness";

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend);

const sources = [
  ["Heart rate", "heart_rate_zones", "total_time"],
  ["Running heart rate", "heart_rate_zones", "running_time"],
  ["Cycling heart rate", "heart_rate_zones", "cycling_time"],
  ["Pace", "pace_zones", "total_time"],
  ["Power", "power_zones", "total_time"],
] as const;

export default function WeeklyZonesCharts({
  weeklyZones,
  selectedWeek,
  onSelectWeek,
}: { weeklyZones: WeeklyZoneData[] } & WeekSelection) {
  const [choice, choose] = useState("Heart rate");
  const available = sources.filter(([, type, field]) =>
    weeklyZones.some((w) => w[type].some((z) => (z[field] ?? 0) > 0)),
  );
  const source = available.find(([name]) => name === choice) ?? available[0];
  if (!source) return <Typography variant="body2">No time in training zones recorded in this period.</Typography>;
  const [name, type, field] = source;
  const dates = weeklyZones.map((w) => w.week_start);
  const index = selectedWeek ? dates.indexOf(selectedWeek) : dates.length - 1;
  const zones = [...new Set(weeklyZones.flatMap((w) => w[type].map((z) => z.zone_index)))].sort((a, b) => a - b);
  const datasets = zones.map((id, i) => {
    const color = colors.chart.zones[i % colors.chart.zones.length];
    return {
      label: `Zone ${id}`,
      maxBarThickness: 42,
      backgroundColor: color,
      data: weeklyZones.map((w) => (w[type].find((z) => z.zone_index === id)?.[field] ?? 0) / 60),
    };
  });
  const total = datasets.reduce((sum, d) => sum + (d.data[index] ?? 0), 0);
  return (
    <>
      <Box sx={row}>
        <Typography variant="h6" component="h3">
          Time in zones
        </Typography>
        <Select
          size="small"
          inputProps={{ "aria-label": "Zone metric" }}
          value={name}
          onChange={(e) => choose(e.target.value)}
          sx={{ fontSize: 14, "& .MuiSelect-select": { py: 0.75 } }}
        >
          {available.map(([label]) => (
            <MenuItem key={label} value={label}>
              {label}
            </MenuItem>
          ))}
        </Select>
      </Box>
      <Box
        sx={{
          display: "grid",
          alignItems: "center",
          gridTemplateColumns: { xs: "minmax(0,1fr)", md: "minmax(0,2fr) minmax(240px,1fr)" },
          gap: { xs: 1, md: 4 },
        }}
      >
        <Box sx={{ ...chartHeight, minWidth: 0, cursor: onSelectWeek ? "pointer" : "auto" }}>
          <Bar
            role="img"
            aria-label={`${name} zones by week`}
            data={{ labels: dates, datasets }}
            options={weeklyOptions(dates, " min", (v) => duration(v / 60), onSelectWeek)}
          />
        </Box>
        <Box sx={{ mt: 1 }}>
          {total > 0 ? (
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              Week of {fullDate(dates[index])} · {duration(total / 60)}
            </Typography>
          ) : (
            <Typography variant="body2">No zone data for this week.</Typography>
          )}
          {datasets.map((d) => {
            const value = d.data[index] ?? 0;
            const percent = total ? (value / total) * 100 : 0;
            return (
              <Box
                key={d.label}
                sx={{
                  display: "grid",
                  alignItems: "center",
                  gap: 1,
                  gridTemplateColumns: "48px 1fr 68px 38px",
                  py: 0.45,
                  fontSize: 13,
                }}
              >
                <span>{d.label}</span>
                <Box sx={{ background: "#eef1f5", height: 8, borderRadius: 1 }}>
                  <Box sx={{ width: `${percent}%`, bgcolor: d.backgroundColor, height: "100%", borderRadius: 1 }} />
                </Box>
                <Box sx={{ textAlign: "right", fontWeight: 600 }}>{duration(value / 60)}</Box>
                <Box sx={{ textAlign: "right", color: "text.secondary" }}>
                  {total ? `${Math.round(percent)}%` : "—"}
                </Box>
              </Box>
            );
          })}
        </Box>
      </Box>
    </>
  );
}
