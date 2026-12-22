import { Box, Paper, Select, ToggleButton, ToggleButtonGroup, Typography, useMediaQuery } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { DateTime } from "luxon";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { fetchTrainingDays } from "../api";
import { useAuthStore } from "../store";
import type { Sport, TrainingDay, YearsStatistics } from "../types";
import { buildCalendar, type Metric, type Totals } from "./consistency";
import { duration, fullDate, panel, row, scoreLabels } from "./fitness";
import QueryBoundary from "./QueryBoundary";
import { count, distance } from "./YearlyHistory";

const shades = ["#ffddbd", "#ffb478", "#fa8442", "#db521b", "#9d310d"];
const off = "#e9edf1";
const missing = "repeating-linear-gradient(135deg,#fff1dc 0 3px,#c98552 3px 5px)";
const scales = {
  duration: { name: "Duration", unit: "min", divisor: 60, steps: [30, 60, 90, 120] },
  distance: { name: "Distance", unit: "km", divisor: 1000, steps: [5, 10, 20, 40] },
  tss: { name: "Training load", unit: "TSS", divisor: 1, steps: [25, 50, 100, 150] },
};

function color(workout: TrainingDay, metric: Metric) {
  if (metric === "tss" && !workout.tss_count) return missing;
  const { steps, divisor } = scales[metric];
  return shades[steps.filter((step) => workout[metric] >= step * divisor).length];
}

function value(sum: Totals, metric: Metric, compact = false) {
  if (metric === "duration") return duration(sum.duration / 3600);
  if (metric === "distance") return compact ? `${+(sum.distance / 1000).toFixed(1)} km` : distance(sum.distance);
  if (sum.count && !sum.tss_count) return "—";
  return `${count(Math.round(sum.tss))} TSS${sum.tss_count < sum.count ? "†" : ""}`;
}

function Legend({ metric, total }: { metric: Metric; total: Totals }) {
  const { steps, unit } = scales[metric];
  const incomplete = metric === "tss" && total.tss_count < total.count;
  const keys = [`<${steps[0]}`, ...steps.map((step) => `${step}+`)];
  const legend = [[off, "Off"], ...keys.map((label, i) => [shades[i], label])];
  return (
    <Box sx={{ ...row, mt: 2, color: "text.secondary", fontSize: 12 }}>
      {incomplete ? (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ background: missing, width: 12, height: 12, borderRadius: 3 }} />† No load data for{" "}
          {total.count - total.tss_count} of {total.count} activities
        </span>
      ) : (
        <span>Select a training day to see its activities.</span>
      )}
      <Box sx={{ ...row, justifyContent: "start", columnGap: { xs: 1, sm: 1.5 } }}>
        <span>{unit}</span>
        {legend.map(([background, label]) => (
          <span key={label} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span style={{ background, width: 12, height: 12, borderRadius: 3 }} />
            {label}
          </span>
        ))}
      </Box>
    </Box>
  );
}

interface CalendarProps {
  year: number;
  today: string;
  records: TrainingDay[];
  metric: Metric;
  sport: Sport | undefined;
}

function Calendar({ year, today, records, metric, sport }: CalendarProps) {
  const wide = useMediaQuery("(min-width:1024px)");
  const medium = useMediaQuery("(min-width:600px)");
  const perRow = wide ? 12 : medium ? 6 : 3;
  const { months, active, rest, longest, total } = useMemo(
    () => buildCalendar(year, today, records),
    [year, today, records],
  );
  const [focused, setFocused] = useState("");
  const dates = records.filter((record) => record.date <= today).map((record) => record.date);
  const tabStop = dates.includes(focused) ? focused : dates[dates.length - 1];
  if (!active)
    return (
      <Typography color="text.secondary" sx={{ mt: 2 }}>
        No {sport} activities in {year}.
      </Typography>
    );
  const stats = [
    ["Training days", active],
    [sport ? `Days without ${sport}` : "Rest days", rest],
    ["Longest streak", `${longest} ${longest === 1 ? "day" : "days"}`],
    [scales[metric].name, value(total, metric)],
  ];
  return (
    <>
      <Box
        component="dl"
        sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", sm: "repeat(4, 1fr)" }, gap: 1.5, my: 2 }}
      >
        {stats.map(([label, stat]) => (
          <div key={label}>
            <Typography component="dt" variant="body2" color="text.secondary">
              {label}
            </Typography>
            <Typography component="dd" variant="h5" sx={{ m: 0, fontWeight: 700 }}>
              {stat}
            </Typography>
          </div>
        ))}
      </Box>
      {Array.from({ length: 12 / perRow }, (_, block) => {
        const group = months.slice(block * perRow, (block + 1) * perRow);
        const days = group.flatMap((month) => month.days);
        const offset = days[0].weekday - 1;
        const columns = Math.ceil((days.length + offset) / 7);
        const column = (index: number) => 2 + Math.floor((index + offset) / 7);
        return (
          <Box
            key={group[0].name}
            sx={{
              display: "grid",
              gridTemplateColumns: `26px repeat(${columns}, minmax(0, 1fr))`,
              gap: "3px",
              mt: 2,
              fontSize: 11,
              color: "text.secondary",
              lineHeight: 1.2,
              "& .day": { borderRadius: "3px", aspectRatio: "1" },
              "& [aria-current=date]": { outline: "2px solid #26394a", outlineOffset: "-1px" },
              "& a:hover, & a:focus-visible": { outline: "2px solid #26394a", outlineOffset: 1 },
            }}
          >
            {group.map(({ name, sum, days: monthDays }, i) => {
              const start = days.indexOf(monthDays[0]);
              const end = i === group.length - 1 ? columns + 2 : column(start + monthDays.length);
              return (
                <Box key={name} sx={{ gridColumn: `${column(start)} / ${end}`, gridRow: 1, mb: 0.5 }}>
                  <Typography component="div" sx={{ fontSize: 13, fontWeight: 600 }} color="text.primary">
                    {name}
                  </Typography>
                  {monthDays[0].date > today ? "—" : value(sum, metric, true)}
                </Box>
              );
            })}
            {["Mon", "Wed", "Fri", "Sun"].map((label, i) => (
              <span key={label} style={{ gridColumn: 1, gridRow: 2 + i * 2, alignSelf: "center" }}>
                {label}
              </span>
            ))}
            {days.map(({ date, workout }, i) => {
              const style = {
                gridColumn: column(i),
                gridRow: 2 + ((i + offset) % 7),
                background: workout ? color(workout, metric) : date > today ? "#f8f9fa" : off,
              };
              const current = date === today ? "date" : undefined;
              if (!workout)
                return (
                  <span
                    key={date}
                    className="day"
                    style={style}
                    aria-current={current}
                    title={date > today ? undefined : date}
                  />
                );
              const label = [
                fullDate(date),
                `${workout.count} ${workout.count === 1 ? "activity" : "activities"}`,
                value(workout, "duration"),
                value(workout, "distance"),
                workout.tss_count ? value(workout, "tss") : "No load data",
              ].join(" · ");
              return (
                <Link
                  key={date}
                  className="day"
                  style={style}
                  aria-current={current}
                  aria-label={label}
                  title={label}
                  id={`training-${date}`}
                  tabIndex={date === tabStop ? 0 : -1}
                  onFocus={() => setFocused(date)}
                  onKeyDown={(event) => {
                    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                    event.preventDefault();
                    const next = dates[dates.indexOf(date) + (event.key === "ArrowLeft" ? -1 : 1)];
                    if (next) document.getElementById(`training-${next}`)?.focus();
                  }}
                  to={`/activities?view=list&from=${date}&to=${date}${sport ? `&sport=${sport}` : ""}`}
                />
              );
            })}
          </Box>
        );
      })}
      <Legend metric={metric} total={total} />
    </>
  );
}

export default function TrainingConsistency({
  years,
  sports,
  zone,
}: {
  years: YearsStatistics[];
  sports: Sport[];
  zone: string;
}) {
  const userId = useAuthStore((s) => s.user?.id);
  const [params, setParams] = useSearchParams();
  const now = DateTime.local();
  const available = years
    .filter((y) => y.year <= now.year && y.statistics.some((s) => s.n_activities > 0))
    .map((y) => y.year)
    .sort((a, b) => b - a);
  const choices = Array.from(new Set([now.year, ...available]));
  const year = choices.find((y) => y === Number(params.get("year"))) ?? available[0] ?? now.year;
  const sport = sports.find((s) => s === params.get("heatSport"));
  const metric = (["duration", "distance", "tss"] as const).find((m) => m === params.get("heat")) ?? "duration";
  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true, preventScrollReset: true });
  }
  const query = useQuery({
    queryKey: ["profile", "consistency", userId, zone, year, sport],
    queryFn: () => fetchTrainingDays(year, zone, sport),
  });
  return (
    <Paper variant="outlined" component="section" aria-label="Training consistency" sx={panel}>
      <Box sx={row}>
        <Typography variant="h5" component="h2">
          Training consistency
        </Typography>
        <Box sx={{ ...row, width: { xs: "100%", sm: "auto" }, "& .MuiInputBase-root": { flexGrow: { xs: 1, sm: 0 } } }}>
          <Select
            native
            size="small"
            value={year}
            inputProps={{ "aria-label": "Training year" }}
            onChange={(e) => update("year", String(e.target.value))}
          >
            {choices.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </Select>
          <Select
            native
            size="small"
            value={sport ?? ""}
            inputProps={{ "aria-label": "Training sport" }}
            onChange={(e) => update("heatSport", e.target.value)}
          >
            <option value="">All sports</option>
            {sports.map((s) => (
              <option key={s} value={s}>
                {scoreLabels[s]}
              </option>
            ))}
          </Select>
          <ToggleButtonGroup
            size="small"
            exclusive
            aria-label="Color days by"
            value={metric}
            onChange={(_, v) => {
              if (v) update("heat", v);
            }}
            sx={{
              width: { xs: "100%", sm: "auto" },
              "& button": {
                flexGrow: 1,
                textTransform: "none",
                px: { xs: 0.6, sm: 1.25 },
                py: 0.75,
                fontSize: 13,
                whiteSpace: "nowrap",
              },
              "& button.Mui-selected": { color: "#993906", bgcolor: "#ffede3" },
            }}
          >
            {Object.entries(scales).map(([key, { name }]) => (
              <ToggleButton key={key} value={key}>
                {name}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Box>
      </Box>
      <QueryBoundary
        query={query}
        loadingMessage="Loading training days..."
        errorMessage="Couldn’t load training days."
      >
        {(records) => (
          <Calendar records={records} year={year} today={now.toFormat("yyyy-MM-dd")} metric={metric} sport={sport} />
        )}
      </QueryBoundary>
    </Paper>
  );
}
