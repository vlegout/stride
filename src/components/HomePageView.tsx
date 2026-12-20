import { useState } from "react";
import { Box, Button, CircularProgress, Paper, Typography, Alert, Skeleton } from "@mui/material";
import { Link } from "react-router-dom";
import { DateTime } from "luxon";
import type { Activity, WeeklyActivitySummary } from "../types";
import { colors } from "../colors";
import { clock, formatDistance } from "../utils";
import ActivityBox from "./ActivityBox";
import { getNotificationMessage } from "./activityNotificationUtils";
import { notificationTarget, bestEfforts, effortSummary, targetOf } from "./efforts";

interface HomePageViewProps {
  activities: Activity[];
  calendar?: WeeklyActivitySummary[];
  calendarState?: "ready" | "loading" | "error";
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
}

const panel = { p: { xs: 2, sm: 2.5 }, borderRadius: 2 };
const sports = ["running", "cycling", "swimming"] as const;

function TrainingOverview({ calendar }: { calendar: WeeklyActivitySummary[] }) {
  const [selected, setSelected] = useState<number | null>(null);
  const now = DateTime.local();
  const start = now.startOf("week");
  const week = (offset: number) =>
    calendar.filter(
      (a) =>
        a.start_time >= start.minus({ weeks: offset }).toSeconds() &&
        a.start_time < start.plus({ weeks: 1 - offset }).toSeconds(),
    );
  const totals = (days: WeeklyActivitySummary[]) => [
    days.reduce((sum, a) => sum + a.total_distance, 0),
    days.reduce((sum, a) => sum + a.total_timer_time, 0),
    days.reduce((sum, a) => sum + (a.training_stress_score ?? 0), 0),
    days.length,
  ];
  const current = totals(week(0)),
    prev = totals(week(1));
  const days = Array.from({ length: 28 }, (_, i) => start.plus({ days: i - 21 }));
  const number = (n: number) => String(Math.round(n));
  const metrics: [string, (n: number) => string][] = [
    ["Distance", formatDistance],
    ["Time", clock],
    ["Training load (TSS)", number],
    ["Activities", number],
  ];
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1.25fr 1fr" }, gap: 2, mb: 3 }}>
      <Paper variant="outlined" sx={panel}>
        <Typography variant="h5" component="h2">
          This week
        </Typography>
        <Typography variant="body2">
          {start.toFormat("d MMM")} – {start.plus({ days: 6 }).toFormat("d MMM")} · Compared with last week
        </Typography>
        <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 2, mt: 2 }}>
          {metrics.map(([label, format], idx) => {
            const delta = current[idx] - prev[idx];
            return (
              <Box key={label}>
                <Typography variant="body2">{label}</Typography>
                <Typography variant="h3" component="div" sx={{ fontSize: { xs: 22, md: 28 }, fontWeight: 650 }}>
                  {format(current[idx])}
                </Typography>
                <Typography variant="caption" sx={{ color: delta > 0 ? "#146b56" : "text.secondary" }}>
                  {delta === 0 ? "Unchanged" : (delta > 0 ? "+" : "−") + format(Math.abs(delta))}
                </Typography>
              </Box>
            );
          })}
        </Box>
      </Paper>
      <Paper variant="outlined" sx={panel}>
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1 }}>
          <Typography variant="h5" component="h2">
            Training calendar
          </Typography>
          <Button component={Link} to="/activities?view=weekly" size="small" sx={{ color: "#a53b0e" }}>
            Training log →
          </Button>
        </Box>
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(7,minmax(0,1fr))", textAlign: "center", gap: 0.6 }}>
          {days.slice(0, 7).map((d) => (
            <Typography variant="caption" key={d.toMillis()}>
              {d.toFormat("ccc")}
            </Typography>
          ))}
          {days.map((d) => {
            const workouts = calendar.filter((a) => DateTime.fromSeconds(a.start_time).hasSame(d, "day"));
            const date = d.toFormat("ccc, d MMM");
            const description = [date, ...workouts.map((a) => a.title)].join(" · ");
            return (
              <Box
                key={d.toMillis()}
                sx={{
                  borderRadius: 1,
                  background: workouts.length ? "#edf2f7" : "#f8f9fa",
                  boxShadow: d.hasSame(now, "day") ? "inset 0 0 0 1.5px #ed642c" : "none",
                  fontSize: 13,
                  minHeight: 34,
                  color: d > now ? "#8b929b" : "inherit",
                }}
              >
                {workouts.length ? (
                  <Box
                    component="button"
                    type="button"
                    onClick={() => setSelected(selected === d.toMillis() ? null : d.toMillis())}
                    aria-pressed={selected === d.toMillis()}
                    title={description}
                    aria-label={description}
                    sx={{
                      display: "block",
                      cursor: "pointer",
                      width: "100%",
                      font: "inherit",
                      border: 0,
                      background: selected === d.toMillis() ? "#ffe3d4" : "transparent",
                      color: "inherit",
                      py: 0.25,
                      "&:hover": { background: "#ffe3d4" },
                    }}
                  >
                    {d.day}
                    <Box sx={{ display: "flex", justifyContent: "center", gap: "3px", py: "2px" }}>
                      {sports
                        .filter((s) => workouts.some((a) => a.sport === s))
                        .map((s) => (
                          <Box key={s} sx={{ width: 7, height: 7, borderRadius: "50%", bgcolor: colors.chart[s] }} />
                        ))}
                    </Box>
                  </Box>
                ) : (
                  <Box title={date} sx={{ py: 0.25 }}>
                    {d.day}
                  </Box>
                )}
              </Box>
            );
          })}
        </Box>
        {selected != null &&
          calendar
            .filter((a) => DateTime.fromSeconds(a.start_time).startOf("day").toMillis() === selected)
            .map((a) => (
              <Button key={a.id} component={Link} to={`/activities/${a.id}`} sx={{ color: "#a53b0e" }}>
                {a.title} · {formatDistance(a.total_distance)} →
              </Button>
            ))}
        <Box sx={{ display: "flex", gap: 2, mt: 1.5 }}>
          {sports.map((s) => (
            <Typography
              key={s}
              variant="caption"
              sx={{ textTransform: "capitalize", display: "flex", alignItems: "center", gap: 0.5 }}
            >
              <Box component="span" sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: colors.chart[s] }} />
              {s}
            </Typography>
          ))}
        </Box>
      </Paper>
    </Box>
  );
}

const HomePageView = ({
  activities,
  calendar = [],
  calendarState = "ready",
  hasMore,
  isLoadingMore,
  onLoadMore,
}: HomePageViewProps) => {
  const achievements = activities
    .filter((a) => a.race || a.notifications?.length)
    .slice(0, 3)
    .flatMap((a) => {
      const efforts = bestEfforts(a);
      return [
        ...(a.notifications ?? []).map((n) => {
          const target = notificationTarget(n);
          const performance = efforts.find((p) => targetOf(p) === target);
          const summary = performance && effortSummary(performance, undefined, n);
          return {
            label: summary ? [summary.badge, summary.label, summary.result].join(" · ") : getNotificationMessage(n),
            to: `/activities/${a.id}?effort=${target}`,
            id: n.id,
          };
        }),
        ...(a.race ? [{ label: `Race completed · ${a.title}`, to: `/activities/${a.id}`, id: a.id }] : []),
      ];
    })
    .slice(0, 3);
  return (
    <Box>
      <Typography variant="h3" component="h1" sx={{ mb: 2 }}>
        Dashboard
      </Typography>
      {calendarState === "loading" ? (
        <Skeleton variant="rounded" height={260} />
      ) : calendarState === "error" ? (
        <Alert severity="warning">Training calendar unavailable</Alert>
      ) : (
        <TrainingOverview calendar={calendar} />
      )}
      {!!achievements.length && (
        <Box sx={{ mb: 3 }}>
          <Typography variant="h5" component="h2" sx={{ mb: 1.5 }}>
            Recent achievements
          </Typography>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", sm: "repeat(auto-fit,minmax(200px,1fr))" },
              gap: 1,
            }}
          >
            {achievements.map((a) => (
              <Box
                component={Link}
                key={a.id}
                to={a.to}
                sx={{
                  borderLeft: "3px solid #ff6b35",
                  p: 1.5,
                  bgcolor: "#fff5ee",
                  color: "#773314",
                  textDecoration: "none",
                  fontSize: 14,
                  fontWeight: 600,
                  "&:hover": { bgcolor: "#ffe7d9" },
                }}
              >
                {a.label} →
              </Box>
            ))}
          </Box>
        </Box>
      )}
      <Typography variant="h5" component="h2" sx={{ mb: 1.5 }}>
        Recent Activities
      </Typography>
      <Paper variant="outlined" sx={{ overflow: "hidden" }}>
        {activities.map((activity) => (
          <ActivityBox key={activity.id} activity={activity} />
        ))}
        {!activities.length && (
          <Box sx={{ p: 3, textAlign: "center" }}>
            <Typography>No activities yet</Typography>
            <Button component={Link} to="/upload">
              Upload a workout
            </Button>
          </Box>
        )}
      </Paper>
      {hasMore && (
        <Box sx={{ textAlign: "center", my: 2 }}>
          <Button variant="outlined" onClick={onLoadMore} disabled={isLoadingMore}>
            {isLoadingMore && <CircularProgress size={20} sx={{ mr: 1 }} />}
            {isLoadingMore ? "Loading..." : "Load More Activities"}
          </Button>
        </Box>
      )}
    </Box>
  );
};
export default HomePageView;
