import { Box, ButtonBase, Tooltip, Typography } from "@mui/material";
import type { PerceivedEffort } from "../types";

export const effortLevels = [
  {
    value: 1,
    label: "Very easy",
    hint: "Almost effortless, like a recovery session",
    color: "#52647a",
    tint: "#eef2f6",
  },
  { value: 2, label: "Easy", hint: "Comfortable enough to hold a conversation", color: "#2268b5", tint: "#eaf3ff" },
  { value: 3, label: "Moderate", hint: "Steady work that needs some concentration", color: "#16754a", tint: "#e6f6eb" },
  { value: 4, label: "Hard", hint: "Demanding, sustained effort", color: "#a64908", tint: "#fff0df" },
  { value: 5, label: "Very hard", hint: "Extremely demanding, close to your limit", color: "#b52e41", tint: "#ffecee" },
] as const;

export function EffortBadge({ value }: { value: PerceivedEffort | null | undefined }) {
  if (!value) return null;
  const { color, tint, label } = effortLevels[value - 1];
  return (
    <Box
      component="span"
      title={`Perceived effort ${value} of 5 · ${label}`}
      sx={{
        display: "inline-flex",
        alignItems: "center",
        fontSize: 11,
        lineHeight: "18px",
        px: 0.75,
        gap: 0.5,
        borderRadius: 1,
        flexShrink: 0,
        whiteSpace: "nowrap",
        bgcolor: tint,
        color,
        fontWeight: 650,
      }}
    >
      {value} · {label}
    </Box>
  );
}

interface Props {
  value: PerceivedEffort | null;
  onChange: (value: PerceivedEffort | null) => void;
  disabled?: boolean;
  saving?: boolean;
}

export function EffortSelector({ value, onChange, disabled = false, saving = false }: Props) {
  return (
    <Box sx={{ containerType: "inline-size" }}>
      <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: 2, rowGap: 1 }}>
        <Typography variant="subtitle2">Perceived effort</Typography>
        <Typography
          component="span"
          role="status"
          variant="caption"
          sx={{
            color: "text.secondary",
            order: 1,
            "@container (max-width: 755px)": { order: 0, ml: "auto" },
          }}
        >
          {saving ? (
            "Saving…"
          ) : value ? (
            <Box component="span" sx={{ display: "none", "@container (max-width: 560px)": { display: "inline" } }}>
              {effortLevels[value - 1].label}
            </Box>
          ) : (
            "Unrated"
          )}
        </Typography>
        <Box
          role="group"
          aria-label="Perceived effort"
          sx={{
            display: "grid",
            gridTemplateColumns: "repeat(5,max-content)",
            "@container (max-width: 755px)": { width: "100%" },
            gap: 1,
            "@container (max-width: 560px)": {
              width: "100%",
              gridTemplateColumns: "repeat(5,minmax(0,1fr))",
              gap: 0.75,
            },
          }}
        >
          {effortLevels.map((level) => {
            const active = level.value === value;
            return (
              <Tooltip
                key={level.value}
                describeChild
                arrow
                title={active ? `${level.hint}. Select again to clear.` : level.hint}
              >
                <ButtonBase
                  type="button"
                  aria-label={`${level.value} · ${level.label}`}
                  aria-pressed={active}
                  aria-disabled={disabled}
                  onClick={() => {
                    if (!disabled) onChange(active ? null : level.value);
                  }}
                  sx={{
                    minHeight: 40,
                    px: 1,
                    gap: 0.75,
                    border: "1px solid",
                    borderRadius: 1.5,
                    fontSize: 13,
                    fontWeight: active ? 700 : 500,
                    color: active ? level.color : "text.primary",
                    borderColor: active ? level.color : "#dce2e8",
                    bgcolor: active ? level.tint : "background.paper",
                    cursor: disabled ? "wait" : "pointer",
                    "&:hover": { borderColor: level.color, bgcolor: level.tint },
                    "&:focus-visible": { outline: "2px solid #23374b", outlineOffset: 2 },
                    "@container (max-width: 560px)": { px: 0, minHeight: 44 },
                  }}
                >
                  <Box
                    component="span"
                    sx={{
                      display: "grid",
                      placeItems: "center",
                      borderRadius: "50%",
                      fontWeight: 700,
                      width: 23,
                      height: 23,
                      bgcolor: active ? level.color : level.tint,
                      color: active ? "white" : level.color,
                    }}
                  >
                    {level.value}
                  </Box>
                  <Box component="span" sx={{ "@container (max-width: 560px)": { display: "none" } }}>
                    {level.label}
                  </Box>
                </ButtonBase>
              </Tooltip>
            );
          })}
        </Box>
      </Box>
      <Box
        aria-hidden
        sx={{
          display: "none",
          justifyContent: "space-between",
          mt: 0.5,
          fontSize: 12,
          color: "text.secondary",
          "@container (max-width: 560px)": { display: "flex" },
        }}
      >
        <span>Very easy</span>
        <span>Very hard</span>
      </Box>
    </Box>
  );
}
