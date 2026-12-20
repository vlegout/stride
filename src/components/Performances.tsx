import { Box, Button, ButtonBase, Paper, Typography } from "@mui/material";
import EmojiEvents from "@mui/icons-material/EmojiEvents";
import type { Activity, Performance, PowerPerformance } from "../types";
import { clock } from "../utils";
import { effortSummary, notificationTarget, targetOf } from "./efforts";

interface Props {
  performances: (Performance | PowerPerformance)[];
  activity?: Activity;
  selected?: number;
  onSelect?: (target: number) => void;
}

const Performances = ({ performances, activity, selected, onSelect }: Props) => {
  if (!performances.length) return null;
  const items = [...performances]
    .sort((a, b) => targetOf(a) - targetOf(b))
    .map((p) => {
      const target = targetOf(p);
      const award = activity?.notifications?.find((n) => notificationTarget(n) === target);
      const previous = activity?.previous_bests?.find((b) => b.target === target)?.value;
      return { target, effort: p.effort, ...effortSummary(p, previous, award) };
    });
  const current = items.find((i) => i.target === selected);
  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}>
        <EmojiEvents sx={{ color: "#b56c02", fontSize: 21 }} />
        <Typography variant="h6" component="h2">
          Best efforts
        </Typography>
        {current && (
          <Button sx={{ ml: "auto", color: "#a53b0e" }} size="small" onClick={() => onSelect?.(0)}>
            Full activity
          </Button>
        )}
      </Box>
      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(130px,100%),1fr))", gap: 1 }}>
        {items.map((i) => (
          <ButtonBase
            key={i.target}
            aria-pressed={i === current}
            onClick={() => onSelect?.(i === current ? 0 : i.target)}
            sx={{
              display: "block",
              textAlign: "left",
              p: 1,
              borderRadius: 1.5,
              border: "1px solid",
              borderColor: i === current ? "primary.main" : "transparent",
              bgcolor: i === current ? "#fff1e9" : "#f6f7f9",
              "&:hover": { bgcolor: "#ffede4" },
              "&:focus-visible": { outline: "2px solid #c34a18" },
            }}
          >
            <Typography component="span" variant="body2">
              {i.label}
            </Typography>
            <Typography component="span" sx={{ display: "block" }} variant="h5">
              {i.result}
            </Typography>
            <Typography
              component="span"
              variant="caption"
              sx={{ color: (i.improvement ?? 0) > 0 ? "#177241" : "text.secondary" }}
            >
              {i.change || "View effort"}
            </Typography>
          </ButtonBase>
        ))}
      </Box>
      {current && (
        <Box role="status" sx={{ mt: 1.5 }}>
          <Typography sx={{ fontWeight: 600 }}>
            {[
              current.label,
              current.result,
              current.badge,
              current.effort && `${clock(current.effort.start)} – ${clock(current.effort.end)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Typography>
          <Typography variant="body2">{current.metrics.join(" · ")}</Typography>
          {!current.effort && (
            <Typography variant="body2">Reprocess the original FIT file to show this interval.</Typography>
          )}
        </Box>
      )}
    </Paper>
  );
};
export default Performances;
