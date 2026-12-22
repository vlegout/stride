import { useState } from "react";
import { DateTime } from "luxon";
import {
  Box,
  Button,
  Checkbox,
  IconButton,
  Menu,
  MenuItem,
  Paper,
  TableSortLabel,
  Typography,
  useMediaQuery,
} from "@mui/material";
import { Link } from "react-router-dom";
import ViewColumns from "@mui/icons-material/ViewColumnOutlined";
import Sort from "@mui/icons-material/Sort";
import ExpandMore from "@mui/icons-material/ExpandMore";
import EmojiEventsOutlined from "@mui/icons-material/EmojiEventsOutlined";
import { groupActivities, sortLabels, sports, totals, type LogState, type UpdateLog } from "../activityLog";
import type { Activity, Sport } from "../types";
import { colors } from "../colors";
import { clock, formatDistance, formatSpeed } from "../utils";
import { useActivitiesStore, defaultColumns } from "../store";
import { EffortBadge } from "./PerceivedEffort";
import { ActivityRow, RoutePreview } from "./ActivityBox";

const labels: Record<string, string> = { ...sortLabels, device: "Device", total_training_effect: "Training effect" };
const number = (n: number | null, unit = "") => (n == null ? "—" : Math.round(n) + unit);
const format: Record<string, (a: Activity) => string> = {
  total_distance: (a) => formatDistance(a.total_distance),
  total_timer_time: (a) => clock(a.total_timer_time),
  avg_speed: (a) => formatSpeed(a.avg_speed, a.sport, "—"),
  avg_heart_rate: (a) => number(a.avg_heart_rate || null, " bpm"),
  avg_power: (a) => number(a.avg_power, " W"),
  training_stress_score: (a) => number(a.training_stress_score),
  total_ascent: (a) => number(a.total_ascent, " m"),
  total_calories: (a) => number(a.total_calories),
  device: (a) => a.device,
  total_training_effect: (a) => a.total_training_effect?.toFixed(1) ?? "—",
};
type Controls = { state: LogState; update: UpdateLog };

function sort({ state, update }: Controls, key: string) {
  update({ sort: key, order: state.sortBy === key && state.order === "desc" ? "asc" : "desc" });
}

export function ListOptions({ compact, ...controls }: Controls & { compact: boolean }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const { columns, setColumns } = useActivitiesStore();
  const { order, sortBy } = controls.state;
  const close = () => setAnchor(null);
  return (
    <>
      <IconButton
        aria-label={compact ? "Sort activities" : "Choose columns"}
        onClick={(e) => setAnchor(e.currentTarget)}
      >
        {compact ? <Sort /> : <ViewColumns />}
      </IconButton>
      <Menu open={!!anchor} anchorEl={anchor} onClose={close}>
        {compact
          ? Object.entries(sortLabels).map(([key, label]) => (
              <MenuItem
                key={key}
                selected={key === sortBy}
                onClick={() => {
                  sort(controls, key);
                  close();
                }}
              >
                {label}
                {key === sortBy && (order === "asc" ? " ↑" : " ↓")}
              </MenuItem>
            ))
          : [
              <Typography key="label" sx={{ px: 2, py: 1 }} variant="subtitle2">
                Choose up to 5 metrics
              </Typography>,
              ...Object.keys(format).map((key) => {
                const on = columns.includes(key);
                return (
                  <MenuItem
                    key={key}
                    role="menuitemcheckbox"
                    aria-checked={on}
                    disabled={on ? columns.length === 1 : columns.length >= 5}
                    onClick={() => setColumns(on ? columns.filter((k) => k !== key) : [...columns, key])}
                  >
                    <Checkbox size="small" sx={{ p: 0.5, mr: 1 }} checked={on} tabIndex={-1} />
                    {labels[key]}
                  </MenuItem>
                );
              }),
              <MenuItem
                key="reset"
                onClick={() => {
                  setColumns(defaultColumns);
                  close();
                }}
              >
                Restore defaults
              </MenuItem>,
            ]}
      </Menu>
    </>
  );
}

function Week({
  start,
  rows,
  weekly,
  children,
}: {
  start: DateTime;
  rows: Activity[];
  weekly: boolean;
  children: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(true);
  const t = totals(rows);
  return (
    <Box>
      <Button
        fullWidth
        color="inherit"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        sx={{
          px: 1.5,
          py: 1,
          display: "flex",
          justifyContent: "flex-start",
          gap: 1,
          bgcolor: "#edf1f5",
          borderRadius: 0,
          textTransform: "none",
          fontSize: 13,
          textAlign: "left",
        }}
      >
        <ExpandMore sx={{ transform: expanded ? "none" : "rotate(-90deg)", fontSize: 18 }} />
        <Box component="span" sx={{ flex: 1 }}>
          Week {start.weekNumber} · {start.toFormat("d MMM")} – {start.plus({ days: 6 }).toFormat("d MMM yyyy")}
          {weekly && (
            <Box component="span" sx={{ display: "block", fontWeight: 500 }}>
              {formatDistance(t.distance)} · {clock(t.duration)} · {number(t.tss)} TSS
            </Box>
          )}
        </Box>
        <Box component="span" sx={{ fontWeight: 500, color: "text.secondary" }}>
          {rows.length} {weekly ? (rows.length === 1 ? "activity" : "activities") : "shown"}
        </Box>
      </Button>
      {expanded && (
        <>
          {weekly && (
            <Box
              sx={{ px: 2, py: 1.5, display: "flex", gap: 1.5, flexWrap: "wrap", alignItems: "center", fontSize: 13 }}
            >
              {sports.map((s) => {
                const group = totals(rows.filter((a) => a.sport === s));
                return (
                  group.count > 0 && (
                    <Box
                      key={s}
                      sx={{ pl: 1, borderLeft: 4, borderColor: colors.chart[s as Sport], textTransform: "capitalize" }}
                    >
                      {s} × {group.count} · {formatDistance(group.distance)} · {clock(group.duration)}
                    </Box>
                  )
                );
              })}
              <Typography variant="caption" sx={{ ml: { md: "auto" } }}>
                Avg. {formatDistance(t.distance / t.count)} · {clock(t.duration / t.count)} per activity
              </Typography>
            </Box>
          )}
          {children}
        </>
      )}
    </Box>
  );
}

export default function ActivitiesTable({ rows, state, update }: Controls & { rows: Activity[] }) {
  const compact = useMediaQuery("(max-width:767px)");
  const weekly = state.view === "weekly";
  const chosen = useActivitiesStore((s) => s.columns);
  const columns = weekly ? defaultColumns : chosen.filter((key) => Object.keys(format).includes(key));
  const grid = {
    display: "grid",
    alignItems: "center",
    gridTemplateColumns: `minmax(230px, 3.6fr) repeat(${columns.length},minmax(0,1fr))`,
    px: { xs: 1, md: 2 },
    columnGap: { xs: 0.5, md: 1 },
    textAlign: "right",
    fontSize: { xs: 12, lg: 14 },
  };
  const renderRow = (a: Activity) =>
    compact ? (
      <ActivityRow key={a.id} activity={a} />
    ) : (
      <Box
        key={a.id}
        component={Link}
        to={`/activities/${a.id}`}
        sx={{
          ...grid,
          py: 1.25,
          borderTop: 1,
          borderColor: "divider",
          color: "inherit",
          textDecoration: "none",
          "&:hover": { bgcolor: "#fff6f1" },
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", textAlign: "left", gap: 1.5, minWidth: 0 }}>
          <RoutePreview activity={a} small />
          <Box sx={{ minWidth: 0 }}>
            <Box sx={{ display: "flex", gap: 0.75, alignItems: "center" }}>
              <Typography noWrap title={a.title} sx={{ fontWeight: 600, fontSize: { xs: 13, lg: 15 } }}>
                {a.title}
              </Typography>
              {a.race && (
                <Box
                  sx={{
                    bgcolor: "#ffe8dc",
                    color: "#92340a",
                    borderRadius: 1,
                    px: 0.75,
                    fontWeight: 600,
                    fontSize: 11,
                  }}
                >
                  Race
                </Box>
              )}
              {!!a.notification_count && (
                <Box
                  aria-label={`${a.notification_count} achievements`}
                  sx={{ display: "flex", alignItems: "center", color: "#8c5800", fontSize: 12 }}
                >
                  <EmojiEventsOutlined sx={{ fontSize: 16 }} />
                  {a.notification_count}
                </Box>
              )}
            </Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
              <EffortBadge value={a.perceived_effort} />
              <Typography noWrap component="div" variant="caption" color="text.secondary">
                <Box component="span" sx={{ textTransform: "capitalize" }}>
                  {a.sport}
                </Box>{" "}
                · {DateTime.fromSeconds(a.start_time).toFormat("d MMM yyyy · HH:mm")}
                {a.city && ` · ${a.city}`}
                {a.country && `, ${a.country}`}
              </Typography>
            </Box>
          </Box>
        </Box>
        {columns.map((key) => (
          <Box
            key={key}
            title={format[key](a)}
            sx={{ overflowWrap: "anywhere", fontWeight: key === "total_distance" ? 600 : 400 }}
          >
            {format[key](a)}
          </Box>
        ))}
      </Box>
    );
  const grouped = weekly || state.sortBy === "start_time";
  return (
    <Paper variant="outlined" sx={{ borderRadius: 2 }}>
      {!compact && (
        <Box
          sx={{
            ...grid,
            py: 1.5,
            position: "sticky",
            top: 0,
            bgcolor: "white",
            borderRadius: 2,
            zIndex: 1,
            fontSize: 12,
            color: "text.secondary",
            fontWeight: 600,
          }}
        >
          {["start_time", ...columns].map((key, i) => {
            const name = i ? labels[key] : "Activity";
            const active = state.sortBy === key;
            return (
              <Box key={key} sx={{ textAlign: i ? "right" : "left" }}>
                {!weekly && key in sortLabels ? (
                  <TableSortLabel
                    active={active}
                    direction={active ? state.order : "desc"}
                    hideSortIcon
                    onClick={() => sort({ state, update }, key)}
                    sx={{ flexDirection: i ? "row-reverse" : "row" }}
                  >
                    {name}
                  </TableSortLabel>
                ) : (
                  name
                )}
              </Box>
            );
          })}
        </Box>
      )}
      {!weekly && !grouped && (
        <Button color="inherit" size="small" onClick={() => update({ sort: "", order: "" })}>
          {labels[state.sortBy]} {state.order === "asc" ? "↑" : "↓"} · Reset sort
        </Button>
      )}
      {grouped
        ? [...groupActivities(rows, "week")].map(([key, activities]) => (
            <Week key={key} start={DateTime.fromMillis(key)} weekly={weekly} rows={activities}>
              {activities.map(renderRow)}
            </Week>
          ))
        : rows.map(renderRow)}
    </Paper>
  );
}
