import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Box,
  Button,
  Paper,
  Select,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import CalendarTodayOutlined from "@mui/icons-material/CalendarTodayOutlined";
import Timeline from "@mui/icons-material/Timeline";
import RouteOutlined from "@mui/icons-material/RouteOutlined";
import PublicOutlined from "@mui/icons-material/PublicOutlined";
import GridViewOutlined from "@mui/icons-material/GridViewOutlined";
import DirectionsRun from "@mui/icons-material/DirectionsRun";
import DirectionsBike from "@mui/icons-material/DirectionsBike";
import MapOutlined from "@mui/icons-material/MapOutlined";
import InfoOutlined from "@mui/icons-material/InfoOutlined";
import { DateTime } from "luxon";
import { fetchHeatmap } from "../api";
import { useAuthStore } from "../store";
import { dateWindow, routeStats, sportColors } from "../heatmap";
import QueryBoundary from "../components/QueryBoundary";
import MapHeatmap from "../components/MapHeatmap";
import { row } from "../components/fitness";
import type { HeatmapPolyline } from "../types";

function Stats({ lines }: { lines: HeatmapPolyline[] }) {
  const stats = useMemo(() => routeStats(lines), [lines]);
  const values = [
    { label: "Activities", value: stats.activities.toLocaleString("en-US"), icon: Timeline },
    {
      label: "Distance",
      value: (stats.distance / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 }),
      unit: "km",
      icon: RouteOutlined,
    },
    {
      label: "Countries",
      value: stats.countries.toString(),
      icon: PublicOutlined,
      hint: "Distinct countries recorded at the start of mapped activities.",
    },
    {
      label: "Unique tiles",
      value: stats.tiles.toLocaleString("en-US"),
      icon: GridViewOutlined,
      hint: "Map squares crossed by your routes at zoom level 14. Changing zoom keeps this count the same.",
    },
  ];
  return (
    <Box
      component="dl"
      aria-label="Mapped activity totals"
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "1fr 1fr", sm: "repeat(4,1fr)" },
        m: 0,
        py: { xs: 1.75, sm: 2.25 },
        rowGap: 1.75,
        borderBottom: 1,
        borderColor: "divider",
      }}
    >
      {values.map(({ label, value, unit, icon: Icon, hint }) => (
        <Box
          key={label}
          sx={{
            px: { xs: 1.75, sm: 2, md: 3 },
            borderLeft: 1,
            borderColor: "divider",
            "&:first-of-type": { border: 0 },
            "&:nth-of-type(3)": { borderLeftWidth: { xs: 0, sm: 1 } },
          }}
        >
          <Typography
            component="dt"
            variant="body2"
            color="text.secondary"
            sx={{ display: "flex", alignItems: "center", gap: { xs: 0.5, sm: 0.75 }, fontSize: 13 }}
          >
            <Icon sx={{ fontSize: 17, "@media (max-width:359px)": { display: "none" } }} />
            {label}
            {hint && (
              <Tooltip title={hint} enterTouchDelay={0}>
                <Box
                  component="button"
                  aria-label={`About ${label.toLowerCase()}`}
                  sx={{ display: "inline-flex", color: "inherit", background: "none", border: 0, p: 0, cursor: "help" }}
                >
                  <InfoOutlined sx={{ fontSize: 14 }} />
                </Box>
              </Tooltip>
            )}
          </Typography>
          <Typography
            component="dd"
            sx={{
              m: 0,
              mt: 0.25,
              fontSize: { xs: 21, md: 26 },
              fontWeight: 650,
              letterSpacing: "-.03em",
              lineHeight: 1.25,
            }}
          >
            {value}
            {unit && (
              <Box component="span" sx={{ fontWeight: 500, ml: 0.6, fontSize: 16, color: "text.secondary" }}>
                {unit}
              </Box>
            )}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

function Explorer({ lines }: { lines: HeatmapPolyline[] }) {
  const [sport, setSport] = useState("all");
  const [period, setPeriod] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const today = DateTime.local();
  const years = useMemo(
    () =>
      Array.from(new Set(lines.map((line) => new Date(line.start_time * 1000).getFullYear()))).sort((a, b) => b - a),
    [lines],
  );
  const { min, max, valid } = dateWindow(period, from, to, today);
  const filtered = useMemo(
    () =>
      lines.filter(
        (line) => (sport === "all" || line.sport === sport) && line.start_time >= min && line.start_time < max,
      ),
    [lines, sport, min, max],
  );
  const controls = (
    <>
      <ToggleButtonGroup
        exclusive
        size="small"
        aria-label="Sport"
        value={sport}
        onChange={(_, v) => {
          if (v) setSport(v);
        }}
        sx={{
          width: { xs: "100%", sm: "auto" },
          order: { xs: 1, sm: 0 },
          bgcolor: "white",
          "& button": {
            flexGrow: 1,
            px: { xs: 1, sm: 1.5 },
            gap: 0.7,
            textTransform: "none",
            fontSize: 13,
            height: 40,
          },
          "& button.Mui-selected": { color: "#25384a", fontWeight: 650, bgcolor: "#e9eef3" },
        }}
      >
        <ToggleButton value="all">All sports</ToggleButton>
        <ToggleButton value="running">
          <DirectionsRun sx={{ color: sportColors.running, fontSize: 19 }} />
          Running
        </ToggleButton>
        <ToggleButton value="cycling">
          <DirectionsBike sx={{ color: sportColors.cycling, fontSize: 19 }} />
          Cycling
        </ToggleButton>
      </ToggleButtonGroup>
      <Select
        native
        value={period}
        size="small"
        onChange={(e) => setPeriod(e.target.value)}
        inputProps={{ "aria-label": "Date range" }}
        sx={{ bgcolor: "white", fontSize: 14, height: 40 }}
        startAdornment={<CalendarTodayOutlined sx={{ fontSize: 17, mr: 1, color: "text.secondary" }} />}
      >
        <option value="all">All time</option>
        <option value="30d">Last 30 days</option>
        <option value="90d">Last 90 days</option>
        <option value="year">This year</option>
        {years
          .filter((year) => year < today.year)
          .map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        <option value="custom">Custom dates</option>
      </Select>
    </>
  );
  return (
    <>
      <Box sx={{ ...row, mb: 2 }}>
        <Typography component="h1" variant="h4" sx={{ fontSize: { xs: 24, sm: 30 }, fontWeight: 650, flexGrow: 1 }}>
          Heatmap
        </Typography>
        {lines.length > 0 && controls}
      </Box>
      {period === "custom" && (
        <Box
          sx={{
            ...row,
            justifyContent: "flex-end",
            mb: 2,
            mt: 2.5,
            "& .MuiTextField-root": {
              flex: { xs: "1 1 125px", sm: "0 1 180px" },
              minWidth: 0,
              bgcolor: "white",
              "& input": { fontSize: 14, px: 1 },
            },
          }}
        >
          <TextField
            label="From"
            type="date"
            size="small"
            value={from}
            error={!valid}
            onChange={(e) => setFrom(e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            label="Through"
            type="date"
            size="small"
            value={to}
            error={!valid}
            onChange={(e) => setTo(e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
          />
        </Box>
      )}
      <Paper variant="outlined" sx={{ borderRadius: 2, overflow: "hidden" }}>
        {lines.length > 0 && valid && <Stats lines={filtered} />}
        {filtered.length > 0 ? (
          <MapHeatmap polylines={filtered} />
        ) : (
          <Box sx={{ textAlign: "center", px: 2, py: 7 }}>
            <MapOutlined sx={{ fontSize: 40, color: "text.secondary" }} />
            {!valid ? (
              <Typography role="alert">Choose an end date on or after the start date.</Typography>
            ) : lines.length ? (
              <>
                <Typography>No routes match these filters.</Typography>
                <Button
                  onClick={() => {
                    setSport("all");
                    setPeriod("all");
                    setFrom("");
                    setTo("");
                  }}
                >
                  Clear filters
                </Button>
              </>
            ) : (
              <>
                <Typography variant="h5" component="h2">
                  No routes yet
                </Typography>
                <Typography color="text.secondary" sx={{ my: 1 }}>
                  Upload a run or ride with GPS data to see it here.
                </Typography>
                <Button component={Link} to="/upload" variant="contained">
                  Upload activity
                </Button>
              </>
            )}
          </Box>
        )}
      </Paper>
    </>
  );
}

export default function Heatmap() {
  const user = useAuthStore((s) => s.user?.id);
  const query = useQuery({ queryKey: ["heatmap", user], queryFn: fetchHeatmap });
  return (
    <QueryBoundary query={query} loadingMessage="Loading routes…" errorMessage="Couldn’t load your routes.">
      {(data) => <Explorer lines={data.polylines} />}
    </QueryBoundary>
  );
}
