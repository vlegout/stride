import { Box, ToggleButton, ToggleButtonGroup } from "@mui/material";

export const ranges = {
  "30d": "30 days",
  "90d": "90 days",
  "6m": "6 months",
  "1y": "1 year",
  "2y": "2 years",
  "5y": "5 years",
};
export type DateRangeOption = keyof typeof ranges;

interface DateSelectorProps {
  selectedRange: DateRangeOption;
  onChange: (range: DateRangeOption) => void;
}

export default function DateSelector({ selectedRange, onChange }: DateSelectorProps) {
  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={selectedRange}
      aria-label="Date range"
      onChange={(_, range: DateRangeOption | null) => {
        if (range) onChange(range);
      }}
      sx={{
        background: "white",
        width: { xs: "100%", sm: "auto" },
        "& button": {
          flex: { xs: 1, sm: "none" },
          minHeight: 40,
          px: { xs: 0.5, sm: 1.5 },
          textTransform: "none",
          fontSize: 13,
        },
        "& button.Mui-selected": { color: "#993906", bgcolor: "#ffede3" },
      }}
    >
      {Object.entries(ranges).map(([key, label]) => (
        <ToggleButton key={key} value={key} aria-label={label}>
          <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
            {label}
          </Box>
          <Box component="span" sx={{ display: { xs: "inline", sm: "none" } }}>
            {key.toUpperCase()}
          </Box>
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
