import { useState, useEffect, useEffectEvent } from "react";
import { DateTime } from "luxon";
import {
  Box,
  Button,
  Checkbox,
  Chip,
  Drawer,
  FormControlLabel,
  IconButton,
  InputAdornment,
  MenuItem,
  Paper,
  Select,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
} from "@mui/material";
import ExpandMore from "@mui/icons-material/ExpandMore";
import Search from "@mui/icons-material/Search";
import Tune from "@mui/icons-material/Tune";
import Close from "@mui/icons-material/Close";
import FormatListBulleted from "@mui/icons-material/FormatListBulleted";
import CalendarMonthOutlined from "@mui/icons-material/CalendarMonthOutlined";
import ViewWeekOutlined from "@mui/icons-material/ViewWeekOutlined";
import { ranges, sports, type LogState, type UpdateLog } from "../activityLog";
import { useActivitiesStore, type LogView } from "../store";
import type { ActivityTotals } from "../types";
import { clock, formatDistance } from "../utils";
import { effortLevels } from "./PerceivedEffort";
import { ListOptions } from "./ActivitiesTable";

type Props = { state: LogState; update: UpdateLog };
const row = { display: "flex", gap: 1, alignItems: "center" };
const capitalize = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);
const views = [
  ["list", FormatListBulleted],
  ["weekly", ViewWeekOutlined],
  ["calendar", CalendarMonthOutlined],
] as const;

export function LogSummary({
  current,
  previous,
  comparison,
}: {
  current: ActivityTotals;
  previous: ActivityTotals | null;
  comparison: string;
}) {
  const [expanded, toggle] = useState(false);
  const metrics: [keyof ActivityTotals, string, (n: number) => string][] = [
    ["count", "Activities", String],
    ["distance", "Distance", formatDistance],
    ["duration", "Time", clock],
    ["ascent", "Ascent", (n) => `${Math.round(n)} m`],
    ["tss", "Load (TSS)", (n) => String(Math.round(n))],
  ];
  return (
    <Paper variant="outlined" sx={{ borderRadius: 2, mb: 2, py: { xs: 1, sm: 1.5 } }} aria-live="polite">
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "auto auto auto 34px", sm: "repeat(5,1fr)" }, rowGap: 1 }}>
        {metrics.map(([key, label, format]) => {
          const delta = current[key] - (previous?.[key] ?? 0);
          return (
            <Box
              key={key}
              sx={{
                px: { xs: 0.875, sm: 2 },
                minWidth: 0,
                overflowWrap: "anywhere",
                display: { xs: !expanded && (key === "ascent" || key === "tss") ? "none" : "block", sm: "block" },
                borderLeft: { sm: key === "count" ? 0 : 1 },
                borderColor: { sm: "divider" },
              }}
            >
              <Typography variant="caption" color="text.secondary">
                {label}
              </Typography>
              <Typography sx={{ fontWeight: 650, letterSpacing: "-.025em", fontSize: { xs: 16, md: 22 } }}>
                {format(current[key])}
              </Typography>
              {previous && (
                <Typography variant="caption" sx={{ color: delta > 0 ? "#146b56" : "text.secondary" }}>
                  {delta === 0 ? "Unchanged" : (delta > 0 ? "+" : "−") + format(Math.abs(delta))}
                </Typography>
              )}
            </Box>
          );
        })}
        <IconButton
          aria-label={expanded ? "Show fewer totals" : "Show all totals"}
          aria-expanded={expanded}
          onClick={() => toggle(!expanded)}
          sx={{ display: { sm: "none" }, gridColumn: 4, gridRow: 1, alignSelf: "center" }}
        >
          <ExpandMore sx={{ transform: expanded ? "rotate(180deg)" : "none" }} />
        </IconButton>
      </Box>
      {previous && (
        <Typography variant="caption" component="p" sx={{ mt: 1, px: 2 }}>
          Compared with {comparison}
        </Typography>
      )}
    </Paper>
  );
}

function SportSelect({ value, change }: { value: string; change: (v: string) => void }) {
  return (
    <Select
      size="small"
      displayEmpty
      value={value}
      inputProps={{ "aria-label": "Sport" }}
      onChange={(e) => change(e.target.value)}
      sx={{ bgcolor: "white", minWidth: 140 }}
    >
      <MenuItem value="">All sports</MenuItem>
      {sports.map((s) => (
        <MenuItem key={s} value={s}>
          {capitalize(s)}
        </MenuItem>
      ))}
    </Select>
  );
}

function Filters({ state, update, close, compact }: Props & { close: () => void; compact: boolean }) {
  const [values, set] = useState(state.filters);
  const change = (name: string, value: string) => set({ ...values, [name]: value });
  const today = DateTime.local();
  const invalid =
    (values.from && values.to && values.from > values.to) ||
    ranges.some(([key]) => {
      const min = values[`min_${key}`],
        max = values[`max_${key}`];
      return min && max && +min > +max;
    });
  return (
    <Box
      component="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!invalid) {
          update({ ...values, q: state.filters.q });
          close();
        }
      }}
      sx={{
        display: "flex",
        flexDirection: "column",
        width: compact ? "100%" : 420,
        maxHeight: compact ? "90dvh" : "100%",
        height: compact ? "auto" : "100%",
      }}
    >
      <Box sx={{ ...row, justifyContent: "space-between", px: 2, py: 1 }}>
        <Typography variant="h4" component="h2">
          Filter activities
        </Typography>
        <IconButton aria-label="Close filters" onClick={close}>
          <Close />
        </IconButton>
      </Box>
      <Box sx={{ p: 2, pt: 1, overflowY: "auto", flex: 1, display: "grid", gap: 2 }}>
        <Box sx={{ ...row, flexWrap: "wrap" }}>
          <SportSelect value={values.sport} change={(v) => change("sport", v)} />
          <Select
            size="small"
            displayEmpty
            inputProps={{ "aria-label": "Workout type" }}
            value={values.type}
            onChange={(e) => change("type", e.target.value)}
          >
            <MenuItem value="">All types</MenuItem>
            <MenuItem value="race">Race</MenuItem>
            <MenuItem value="training">Training</MenuItem>
          </Select>
        </Box>
        <Select
          size="small"
          displayEmpty
          inputProps={{ "aria-label": "Perceived effort" }}
          value={values.perceived_effort}
          onChange={(e) => change("perceived_effort", e.target.value)}
        >
          <MenuItem value="">All effort levels</MenuItem>
          {effortLevels.map((level) => (
            <MenuItem key={level.value} value={String(level.value)}>
              {level.value} · {level.label}
            </MenuItem>
          ))}
          <MenuItem value="unrated">Unrated</MenuItem>
        </Select>
        <Box>
          <Typography variant="subtitle2">Period</Typography>
          <Box sx={{ ...row, gap: 0, flexWrap: "wrap" }}>
            {[7, 30, 90].map((days) => (
              <Button
                size="small"
                key={days}
                sx={{ color: "#a53b0e" }}
                onClick={() =>
                  set({
                    ...values,
                    from: today.minus({ days: days - 1 }).toISODate() || "",
                    to: today.toISODate() || "",
                  })
                }
              >
                Last {days} days
              </Button>
            ))}
            <Button size="small" color="inherit" onClick={() => set({ ...values, from: "", to: "" })}>
              All time
            </Button>
          </Box>
          <Box sx={{ ...row, mt: 1 }}>
            {["from", "to"].map((name) => (
              <TextField
                fullWidth
                size="small"
                key={name}
                type="date"
                label={capitalize(name)}
                value={values[name]}
                onChange={(e) => change(name, e.target.value)}
                slotProps={{ inputLabel: { shrink: true } }}
              />
            ))}
          </Box>
        </Box>
        {ranges.map(([key, label, unit]) => (
          <Box key={key}>
            <Typography variant="subtitle2" sx={{ mb: 1.5 }}>
              {label} ({unit})
            </Typography>
            <Box sx={row}>
              {["min", "max"].map((bound) => {
                const name = `${bound}_${key}`;
                return (
                  <TextField
                    fullWidth
                    key={name}
                    size="small"
                    label={`${capitalize(bound)} ${label.toLowerCase()}`}
                    type="number"
                    value={values[name]}
                    onChange={(e) => change(name, e.target.value)}
                    slotProps={{ htmlInput: { min: 0, step: "any" } }}
                  />
                );
              })}
            </Box>
          </Box>
        ))}
        <FormControlLabel
          label="With achievements"
          control={
            <Checkbox
              checked={!!values.achievements}
              onChange={(e) => change("achievements", e.target.checked ? "true" : "")}
            />
          }
        />
        {invalid && (
          <Typography role="alert" color="error">
            Check that each range starts at or below its end.
          </Typography>
        )}
      </Box>
      <Box sx={{ ...row, p: 2, pb: "max(16px, env(safe-area-inset-bottom))", borderTop: 1, borderColor: "divider" }}>
        <Button
          color="inherit"
          onClick={() => set(Object.fromEntries(Object.keys(values).map((k) => [k, k === "q" ? values.q : ""])))}
        >
          Reset
        </Button>
        <Button variant="contained" type="submit" fullWidth disabled={!!invalid}>
          Apply filters
        </Button>
      </Box>
    </Box>
  );
}

function SearchField({ value, update }: { value: string; update: UpdateLog }) {
  const [text, set] = useState(value);
  const compact = useMediaQuery("(max-width:767px)");
  const commit = useEffectEvent((q: string) => update({ q }, true));
  useEffect(() => set(value), [value]);
  useEffect(() => {
    if (text === value) return;
    const timer = window.setTimeout(() => commit(text), 300);
    return () => window.clearTimeout(timer);
  }, [text, value]);
  return (
    <TextField
      type="search"
      size="small"
      value={text}
      onChange={(e) => set(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          update({ q: text }, true);
        }
      }}
      placeholder={compact ? "Search" : "Search title, location or description"}
      sx={{ flex: 1, bgcolor: "white", minWidth: 0 }}
      slotProps={{
        htmlInput: { "aria-label": "Search activities", maxLength: 200 },
        input: {
          startAdornment: (
            <InputAdornment position="start">
              <Search fontSize="small" />
            </InputAdornment>
          ),
        },
      }}
    />
  );
}

export default function ActivitiesPageView({ state, update }: Props) {
  const { view, filters: f } = state;
  const [open, setOpen] = useState(false);
  const compact = useMediaQuery("(max-width:767px)");
  const setView = useActivitiesStore((s) => s.setView);
  const chips: [string, string[]][] = [];
  if (f.sport) chips.push([capitalize(f.sport), ["sport"]]);
  if (f.type) chips.push([capitalize(f.type), ["type"]]);
  if (f.perceived_effort) {
    const level = effortLevels.find((l) => String(l.value) === f.perceived_effort);
    chips.push([level ? `Effort ${level.value} · ${level.label}` : "Unrated", ["perceived_effort"]]);
  }
  if (f.achievements) chips.push(["With achievements", ["achievements"]]);
  if (f.from || f.to)
    chips.push([
      f.from && f.to ? [f.from, f.to].join(" – ") : f.from ? `From ${f.from}` : `Until ${f.to}`,
      ["from", "to"],
    ]);
  for (const [key, label, unit] of ranges) {
    const min = `min_${key}`,
      max = `max_${key}`;
    if (f[min] || f[max]) chips.push([`${label} ${f[min] || 0}${f[max] ? `–${f[max]}` : "+"} ${unit}`, [min, max]]);
  }
  const clear = (keys: string[]) => update(Object.fromEntries(keys.map((k) => [k, ""])));
  return (
    <Box sx={{ mb: 1.75 }}>
      <Box sx={{ ...row, justifyContent: "space-between", mb: 1.5, flexWrap: "wrap" }}>
        <Typography variant="h3" component="h1" sx={{ fontWeight: 700, fontSize: { xs: 20, md: 28 } }}>
          Activities
        </Typography>
        <ToggleButtonGroup
          exclusive
          size="small"
          aria-label="Activity view"
          value={view}
          onChange={(_, v: LogView | null) => {
            if (v) {
              setView(v);
              update({ view: v });
            }
          }}
          sx={{
            bgcolor: "white",
            "& button": { textTransform: "none", px: { xs: 1, sm: 2 }, gap: 1, fontSize: 13 },
            "& button.Mui-selected": { color: "#993906", bgcolor: "#ffede3" },
          }}
        >
          {views.map(([name, Icon]) => (
            <ToggleButton key={name} value={name}>
              {!compact && <Icon fontSize="small" />}
              {capitalize(name)}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Box>
      <Box sx={row}>
        <SearchField value={f.q} update={update} />
        {!compact && <SportSelect value={f.sport} change={(v) => update({ sport: v })} />}
        <Button
          onClick={() => setOpen(true)}
          variant="outlined"
          startIcon={<Tune />}
          color="inherit"
          sx={{ bgcolor: "white", borderColor: "#bdc2c9", height: 40, px: 1.5 }}
        >
          Filters
        </Button>
        {view === "list" && <ListOptions state={state} update={update} compact={compact} />}
      </Box>
      {(chips.length > 0 || f.q) && (
        <Box sx={{ ...row, mt: 1, flexWrap: "wrap" }}>
          {chips.map(([label, keys]) => (
            <Chip key={label} size="small" label={label} onDelete={() => clear(keys)} />
          ))}
          <Button color="inherit" size="small" onClick={() => clear(Object.keys(f))}>
            Clear all
          </Button>
        </Box>
      )}
      <Drawer anchor={compact ? "bottom" : "right"} open={open} onClose={() => setOpen(false)}>
        {open && <Filters state={state} update={update} close={() => setOpen(false)} compact={compact} />}
      </Drawer>
    </Box>
  );
}
