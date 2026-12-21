import { Box, ButtonBase, Paper, Typography } from "@mui/material";
import { colors } from "../colors";
import { clock } from "../utils";
import type { TracePoint, ZoneSummary } from "../types";
import { zoneRows, type Selection, type ZoneMetric } from "./activityAnalysis";
import { panel, row } from "./fitness";

interface Props {
  zones: ZoneSummary[];
  title: ZoneMetric;
  trace?: TracePoint[];
  selected?: string;
  onSelect?: (selection: Selection | null) => void;
}

export default function ActivityZones({ zones, title, trace = [], selected, onSelect }: Props) {
  if (!zones.length) return null;
  const rows = zoneRows(title, zones, trace);
  const dominant = rows.reduce((a, b) => (a.time >= b.time ? a : b));
  const unit = title === "Pace" ? "/km" : title === "Power" ? "W" : "bpm";
  return (
    <Paper variant="outlined" component="section" aria-label={`${title} zones`} sx={panel}>
      <Box sx={{ ...row, mb: 1 }}>
        <Typography variant="h6" component="h3">
          {title}{" "}
          <Typography component="span" variant="body2" color="text.secondary">
            {unit}
          </Typography>
        </Typography>
        {dominant.time > 0 && <Typography variant="body2">Top zone · Z{dominant.zone}</Typography>}
      </Box>
      {rows.map((r) => {
        const label = `${title} · Z${r.zone}`;
        const active = selected === label;
        const color = colors.chart.zones[r.zone - 1] ?? colors.grey[500];
        return (
          <ButtonBase
            key={r.zone}
            disabled={!onSelect || !r.time || !r.intervals.length}
            aria-pressed={active}
            onClick={() => onSelect?.(active ? null : { label, intervals: r.intervals, metric: title })}
            sx={{
              display: "grid",
              width: "100%",
              gridTemplateColumns: { xs: "32px 1fr auto 44px", sm: "36px 94px 1fr 66px 47px" },
              alignItems: "center",
              gap: 0.75,
              px: 0.5,
              py: 1.2,
              fontSize: 14,
              fontVariantNumeric: "tabular-nums",
              textAlign: "left",
              borderRadius: 1,
              color: r.time ? "text.primary" : "text.secondary",
              fontWeight: r === dominant && r.time ? 700 : 400,
              bgcolor: active ? "#fff1e9" : r === dominant && r.time ? "#f4f7fa" : "transparent",
              "&:hover": { bgcolor: "#fff5ee" },
              "&:focus-visible": { outline: "2px solid #c34a18" },
            }}
          >
            <Box sx={{ borderLeft: `4px solid ${color}`, pl: 0.75 }}>Z{r.zone}</Box>
            <span>{r.range}</span>
            <Box
              sx={{
                gridColumn: { xs: "1/-1", sm: "auto" },
                gridRow: { xs: 2, sm: "auto" },
                borderRadius: 1,
                height: 10,
                bgcolor: "#edf1f5",
              }}
            >
              <Box
                sx={{
                  borderRadius: 1,
                  height: "100%",
                  bgcolor: color,
                  width: `${r.percentage}%`,
                  minWidth: r.time ? 3 : 0,
                }}
              />
            </Box>
            <Box sx={{ textAlign: "right" }}>{clock(r.time)}</Box>
            <Box sx={{ textAlign: "right" }}>
              {r.percentage > 0 && r.percentage < 1 ? "<1" : Math.round(r.percentage)}%
            </Box>
          </ButtonBase>
        );
      })}
    </Paper>
  );
}
