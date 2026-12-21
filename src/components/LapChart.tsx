import { Box, Button, ButtonBase, Paper, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { useMemo, useState } from "react";
import type { Activity, Lap, Sport } from "../types";
import { clock } from "../utils";
import { splits, type Selection } from "./activityAnalysis";
import { panel, row } from "./fitness";

interface Props {
  laps: Lap[];
  sport: Sport;
  activity?: Activity;
  selected?: string;
  onSelect?: (selection: Selection | null) => void;
}

const desktop = { display: { xs: "none", md: "block" } };
const columns = {
  display: "grid",
  alignItems: "center",
  width: "100%",
  textAlign: "right",
  gap: { xs: 0.75, sm: 1.5 },
  gridTemplateColumns: { xs: "1fr 1fr 1fr 1fr", md: "88px 78px 72px 64px minmax(75px,1fr) 70px 58px 65px" },
  px: { xs: 0.5, sm: 1 },
  fontVariantNumeric: "tabular-nums",
};

export default function LapChart({ laps, sport, activity, selected, onSelect }: Props) {
  const { recorded, auto } = useMemo(() => splits(laps, activity), [laps, activity]);
  const [mode, setMode] = useState(recorded.length > 1 || !auto.length ? "recorded" : "auto");
  const [showAll, setShowAll] = useState(false);
  const automatic = mode === "auto";
  const items = automatic ? auto : recorded;
  if (!items.length) return null;
  const ride = sport === "cycling",
    swim = sport === "swimming";
  const unit = ride ? "km/h" : swim ? "/100 m" : "/km";
  const metric = (speed: number) => (ride ? speed : (swim ? 360 : 3600) / speed);
  const display = (v: number) => (ride ? v.toFixed(1) : clock(v));
  const rows = items.map((s) => {
    const distance = s.interval.end_distance - s.interval.start_distance;
    const value = distance > 0 && s.seconds > 0 ? metric((3.6 * distance) / s.seconds) : null;
    return { ...s, distance, value };
  });
  const total = rows.reduce((a, r) => a + r.distance, 0);
  const time = rows.reduce((a, r) => a + r.seconds, 0);
  const speed = activity?.avg_speed || (time ? (3.6 * total) / time : 0);
  const avg = speed ? metric(speed) : 0;
  const comparable = rows.flatMap((r) => (r.partial || r.value == null ? [] : [r.value]));
  const min = Math.min(...comparable),
    max = Math.max(...comparable);
  const spread = Math.max(ride ? 2 : 10, ...comparable.map((v) => Math.abs(v - avg)));
  return (
    <Paper variant="outlined" component="section" aria-label="Splits" sx={{ ...panel, mb: 2 }}>
      <Box sx={row}>
        <Typography variant="h6" component="h2">
          Splits
        </Typography>
        {!!auto.length && !!recorded.length && (
          <ToggleButtonGroup
            exclusive
            size="small"
            value={mode}
            aria-label="Split type"
            onChange={(_, v) => {
              if (v) {
                setMode(v);
                setShowAll(false);
                onSelect?.(null);
              }
            }}
          >
            <ToggleButton value="recorded">Laps</ToggleButton>
            <ToggleButton value="auto">1 km</ToggleButton>
          </ToggleButtonGroup>
        )}
      </Box>
      <Box sx={{ ...row, mt: 0.5, mb: 1.5, color: "text.secondary", fontSize: 13 }}>
        <span>
          {automatic ? "Estimated from distance and elapsed time, including pauses." : "Recorded laps · Active time"}
        </span>
        {!!avg && (
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
            <Box sx={{ borderLeft: "2px dashed #516580", height: 14 }} />
            Average {display(avg)} {unit}
          </Box>
        )}
      </Box>
      <Box sx={{ ...columns, color: "text.secondary", fontSize: 12, pb: 1 }}>
        <Box sx={{ textAlign: "left" }}>{automatic ? "Km" : "Lap"}</Box>
        <Box sx={desktop}>Distance</Box>
        <Box sx={desktop}>Time</Box>
        <span>{ride ? "Speed" : "Pace"}</span>
        <Box sx={desktop} />
        <span>vs avg</span>
        <span>HR</span>
        <Box sx={desktop}>Elev. Δ</Box>
      </Box>
      {(showAll ? rows : rows.slice(0, 12)).map(({ interval, seconds, distance, hr, elevation, value, partial }, i) => {
        const label = `${automatic ? "Kilometre" : "Lap"} ${i + 1}`;
        const active = selected === label;
        const rank =
          value == null || partial || min >= max
            ? ""
            : value === (ride ? max : min)
              ? "Fastest"
              : value === (ride ? min : max)
                ? "Slowest"
                : "";
        const color = rank === "Fastest" ? "#098264" : rank === "Slowest" ? "#986231" : "#3478bb";
        const difference =
          value == null ? 0 : ride ? Math.round((value - avg) * 10) / 10 : Math.round(value) - Math.round(avg);
        const width =
          value == null ? 0 : Math.min(100, Math.max(4, 50 + (42 * (ride ? 1 : -1) * (value - avg)) / spread));
        const length =
          swim || distance < 10 ? `${Math.round(distance)} m` : `${Number((distance / 1000).toFixed(2))} km`;
        const bar = (
          <Box sx={{ position: "relative", height: 9, bgcolor: "#eef2f6", borderRadius: 1 }}>
            <Box sx={{ height: "100%", width: `${width}%`, bgcolor: color, borderRadius: 1 }} />
            <Box sx={{ position: "absolute", left: "50%", top: -5, height: 19, borderLeft: "2px dashed #516580" }} />
          </Box>
        );
        return (
          <ButtonBase
            key={label}
            aria-pressed={active}
            disabled={!onSelect || interval.end <= interval.start}
            onClick={() => onSelect?.(active ? null : { label, intervals: [interval] })}
            sx={{
              ...columns,
              py: 1,
              borderTop: "1px solid #eef0f3",
              fontSize: 14,
              bgcolor: active ? "#fff1e9" : "transparent",
              "&:hover": { bgcolor: "#f5f8fb" },
              "&:focus-visible": { outline: "2px solid #c34a18" },
            }}
          >
            <Box sx={{ textAlign: "left" }}>
              {i + 1}{" "}
              <Box
                component="span"
                sx={{ display: { xs: "none", md: "inline" }, ml: 0.5, fontSize: 12, fontWeight: 700, color }}
              >
                {partial ? "Partial" : rank}
              </Box>
            </Box>
            <Box sx={desktop}>{length}</Box>
            <Box sx={desktop}>{clock(seconds)}</Box>
            <strong>{value == null ? "—" : display(value)}</strong>
            <Box sx={{ ...desktop, position: "relative", mx: 1 }}>{bar}</Box>
            <span>
              {value == null
                ? "—"
                : `${difference > 0 ? "+" : difference < 0 ? "−" : ""}${display(Math.abs(difference))}`}
            </span>
            <span>{hr ?? "—"}</span>
            <Box sx={desktop}>{elevation == null ? "—" : `${elevation > 0 ? "+" : ""}${elevation} m`}</Box>
            <Box
              sx={{
                gridColumn: "1/-1",
                textAlign: "left",
                display: { xs: "block", md: "none" },
                fontSize: 12,
                color: "text.secondary",
              }}
            >
              {length} · {clock(seconds)}
              {elevation != null && ` · ${elevation > 0 ? "+" : ""}${elevation} m`}{" "}
              <Box component="span" sx={{ color, fontWeight: 700 }}>
                {partial ? "Partial" : rank}
              </Box>
            </Box>
            <Box sx={{ display: { md: "none" }, gridColumn: "1/-1", my: 0.5 }}>{bar}</Box>
          </ButtonBase>
        );
      })}
      {rows.length > 12 && (
        <Button
          fullWidth
          size="small"
          aria-expanded={showAll}
          onClick={() => setShowAll((v) => !v)}
          sx={{ mt: 1, color: "#2869ac" }}
        >
          {showAll ? "Show fewer splits" : `Show all ${rows.length} splits`}
        </Button>
      )}
    </Paper>
  );
}
