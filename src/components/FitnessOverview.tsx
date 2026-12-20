import { Box, ButtonBase, Typography } from "@mui/material";
import type { FitnessScore } from "../types";
import { scoreColors, scoreLabels, scoreKeys, summary, type ScoreKey } from "./fitness";

interface FitnessOverviewProps {
  scores: FitnessScore[];
  focus: ScoreKey | null;
  onFocus: (key: ScoreKey | null) => void;
}

export default function FitnessOverview({ scores, focus, onFocus }: FitnessOverviewProps) {
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "repeat(2,minmax(0,1fr))", sm: "repeat(4,minmax(0,1fr))" },
        gap: { xs: 1, md: 1.5 },
        my: 1.5,
      }}
    >
      {scoreKeys.map((key) => {
        const { current, delta, peak, average } = summary(scores.map((s) => s[key]));
        const active = focus === key;
        return (
          <ButtonBase
            key={key}
            aria-pressed={active}
            onClick={() => onFocus(active ? null : key)}
            sx={{
              display: "block",
              textAlign: "left",
              borderRadius: 1.5,
              px: { xs: 1.25, md: 2 },
              py: 1.25,
              border: "1px solid",
              borderColor: active ? scoreColors[key] : "#e4e9ef",
              background: active ? `${scoreColors[key]}0f` : "#fafbfd",
              "&:hover": { borderColor: scoreColors[key] },
              "&:focus-visible": { outline: "2px solid #bf4a1b" },
            }}
          >
            <Box component="span" sx={{ display: "flex", gap: 1, alignItems: "center", fontSize: 13, fontWeight: 600 }}>
              <Box component="span" sx={{ height: 9, width: 9, borderRadius: "50%", bgcolor: scoreColors[key] }} />
              {scoreLabels[key]}
            </Box>
            <Box component="span" sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Typography
                component="span"
                sx={{ fontSize: { xs: 24, md: 30 }, fontWeight: 700, lineHeight: 1.4, letterSpacing: "-.035em" }}
              >
                {current}
              </Typography>
              {scores.length > 1 && (
                <Box component="span" sx={{ fontSize: 13, fontWeight: 600, color: delta > 0 ? "#146b56" : "#596573" }}>
                  {delta > 0 ? "+" : ""}
                  {delta === 0 ? "±0" : delta}
                </Box>
              )}
            </Box>
            <Typography variant="caption" sx={{ color: "#566375" }}>
              Peak {peak} · Avg {average}
            </Typography>
          </ButtonBase>
        );
      })}
    </Box>
  );
}
