import { DateTime } from "luxon";
import { Box, Button, IconButton, Paper, Typography } from "@mui/material";
import ChevronLeft from "@mui/icons-material/ChevronLeft";
import ChevronRight from "@mui/icons-material/ChevronRight";
import { groupActivities, totals, type LogState, type UpdateLog } from "../activityLog";
import type { Activity } from "../types";
import { colors } from "../colors";
import { clock, formatDistance } from "../utils";
import { ActivityRow } from "./ActivityBox";

export default function ActivityCalendar({
  rows,
  state,
  update,
}: {
  rows: Activity[];
  state: LogState;
  update: UpdateLog;
}) {
  const { month, filters } = state;
  const picked = state.day && DateTime.fromISO(state.day).toMillis();
  const days = groupActivities(rows, "day");
  const weeks = groupActivities(rows, "week");
  const first = month.startOf("week");
  const length = Math.ceil(((month.daysInMonth ?? 0) + month.weekday - 1) / 7);
  const today = DateTime.local();
  const select = (date: DateTime) => update({ month: date.toFormat("yyyy-MM") });
  const visible = (date: DateTime) =>
    (!filters.from || date.endOf("month") >= DateTime.fromISO(filters.from)) &&
    (!filters.to || date.startOf("month") <= DateTime.fromISO(filters.to));
  const selected = picked && days.has(picked) ? picked : Math.max(...days.keys());
  const grid = {
    display: "grid",
    gridTemplateColumns: "repeat(7,minmax(0,1fr)) minmax(0,1.35fr)",
    gap: { xs: 0.35, sm: 0.75 },
    textAlign: "center",
  };
  return (
    <Paper variant="outlined" sx={{ borderRadius: 2, p: { xs: 1, sm: 2 } }}>
      <Box sx={{ display: "flex", alignItems: "center", mb: 1 }}>
        <IconButton
          aria-label="Previous month"
          disabled={!visible(month.minus({ months: 1 }))}
          onClick={() => select(month.minus({ months: 1 }))}
        >
          <ChevronLeft />
        </IconButton>
        <Typography variant="h5" component="h2">
          {month.toFormat("MMMM yyyy")}
        </Typography>
        <IconButton
          aria-label="Next month"
          disabled={!visible(month.plus({ months: 1 }))}
          onClick={() => select(month.plus({ months: 1 }))}
        >
          <ChevronRight />
        </IconButton>
        <Button
          color="inherit"
          size="small"
          sx={{ ml: "auto", px: 1 }}
          disabled={!visible(today)}
          onClick={() => select(today)}
        >
          Today
        </Button>
      </Box>
      <Box sx={grid}>
        {Array.from({ length: 7 }, (_, i) => first.plus({ days: i }).toFormat("ccc")).map((name) => (
          <Typography variant="caption" key={name}>
            {name}
          </Typography>
        ))}
        <Typography variant="caption">Total</Typography>
      </Box>
      {Array.from({ length }, (_, i) => first.plus({ weeks: i })).map((start) => {
        const week = totals(weeks.get(start.toMillis()) ?? []);
        return (
          <Box key={start.toMillis()} sx={{ ...grid, mt: 0.75 }}>
            {Array.from({ length: 7 }, (_, i) => start.plus({ days: i })).map((date) => {
              const key = date.toMillis();
              if (!date.hasSame(month, "month")) return <span key={key} />;
              const activities = days.get(key) ?? [];
              const day = totals(activities);
              return (
                <Box
                  component="button"
                  type="button"
                  key={key}
                  disabled={!day.count}
                  aria-pressed={selected === key}
                  aria-label={[date.toFormat("ccc, d MMM yyyy"), ...activities.map((a) => a.title)].join(" · ")}
                  onClick={() => update({ day: date.toISODate() || "" }, true)}
                  sx={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 0.5,
                    borderRadius: 1,
                    border: 0,
                    p: 0.25,
                    minHeight: { xs: 48, sm: 76 },
                    font: "inherit",
                    fontSize: { xs: 12, sm: 14 },
                    background: selected === key ? "#ffe5d7" : day.count ? "#edf2f7" : "#f8f9fa",
                    color: day.count ? "text.primary" : "text.secondary",
                    cursor: day.count ? "pointer" : "default",
                    fontWeight: day.count ? 600 : 400,
                    boxShadow: date.hasSame(today, "day") ? "inset 0 0 0 1.5px #ed642c" : "none",
                    "&:not(:disabled):hover": { bgcolor: "#ffede3" },
                  }}
                >
                  {date.day}
                  {!!day.count && (
                    <>
                      <Box sx={{ display: "flex", gap: 0.3, flexWrap: "wrap", justifyContent: "center" }}>
                        {activities.map((a) => (
                          <Box
                            component="span"
                            key={a.id}
                            sx={{ width: 7, height: 7, borderRadius: "50%", bgcolor: colors.chart[a.sport] }}
                          />
                        ))}
                      </Box>
                      <Typography variant="caption" sx={{ display: { xs: "none", sm: "block" } }}>
                        {formatDistance(day.distance)}
                      </Typography>
                    </>
                  )}
                </Box>
              );
            })}
            <Box sx={{ alignSelf: "center", fontSize: { xs: 10, sm: 13 }, overflowWrap: "anywhere" }}>
              {week.count ? (
                <>
                  <strong>{+(week.distance / 1000).toFixed(1)} km</strong>
                  <br />
                  {clock(week.duration)}
                </>
              ) : (
                "—"
              )}
            </Box>
          </Box>
        );
      })}
      <Box sx={{ display: "flex", gap: 2, mt: 2, flexWrap: "wrap" }}>
        {Array.from(new Set(rows.map((a) => a.sport))).map((sport) => (
          <Typography
            key={sport}
            variant="caption"
            sx={{ textTransform: "capitalize", pl: 1, borderLeft: 4, borderColor: colors.chart[sport] }}
          >
            {sport}
          </Typography>
        ))}
      </Box>
      {days.size ? (
        <>
          <Typography variant="h6" component="h3" sx={{ mt: 2 }}>
            {DateTime.fromMillis(selected).toFormat("cccc, d MMMM")}
          </Typography>
          {days.get(selected)?.map((a) => (
            <ActivityRow key={a.id} activity={a} />
          ))}
        </>
      ) : (
        <Typography sx={{ my: 2, textAlign: "center" }}>No activities found this month.</Typography>
      )}
    </Paper>
  );
}
