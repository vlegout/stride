import { Alert, Box, Button, IconButton, MenuItem, Paper, Select, Typography } from "@mui/material";
import ChevronLeft from "@mui/icons-material/ChevronLeft";
import ChevronRight from "@mui/icons-material/ChevronRight";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { DateTime } from "luxon";
import { SkeletonStats, SkeletonChart } from "../components/ui/Skeleton";
import QueryBoundary from "../components/QueryBoundary";
import FitnessScoreChart from "../components/FitnessScoreChart";
import WeeklyMetricsCharts from "../components/WeeklyMetricsCharts";
import WeeklyZonesCharts from "../components/WeeklyZonesCharts";
import TSSChart from "../components/TSSChart";
import FTPChart from "../components/FTPChart";
import DateSelector, { ranges, type DateRangeOption } from "../components/DateSelector";
import { fetchFitnessScores, fetchFitnessZones, fetchFitnessFtp } from "../api";
import { filterDataByDateRange, filterWeeklyDataByDateRange } from "../utils/date";
import { duration, panel, row } from "../components/fitness";
import type { FitnessScoresResponse, WeeklyZoneData } from "../types";
import { useAuthStore } from "../store";

const weekLabel = (start: string) => {
  const monday = DateTime.fromISO(start);
  return `${monday.toFormat("d MMM")} – ${monday.plus({ days: 6 }).toFormat("d MMM yyyy")}`;
};

function WeeklyTraining({
  data,
  range,
  zones,
  week,
  select,
}: {
  data: FitnessScoresResponse;
  range: DateRangeOption;
  zones: WeeklyZoneData[];
  week: string | null;
  select: (date: string) => void;
}) {
  const tss = filterWeeklyDataByDateRange(data.weekly_tss, range);
  const running = filterWeeklyDataByDateRange(data.weekly_running, range);
  const cycling = filterWeeklyDataByDateRange(data.weekly_cycling, range);
  const swimming = filterWeeklyDataByDateRange(data.weekly_swimming, range);
  if (!tss.length) return <Alert severity="info">No weekly training data for this period.</Alert>;
  const match = tss.findIndex((w) => w.week_start === week);
  const index = match < 0 ? tss.length - 1 : match;
  const start = tss[index].week_start;
  const end = DateTime.fromISO(start).plus({ days: 6 }).toISODate();
  const selection = { selectedWeek: start, onSelectWeek: select };
  const volumes = [running, cycling, swimming].map((group) => group.find((w) => w.week_start === start));
  const hours = volumes.reduce((sum, w) => sum + (w?.time ?? 0), 0);
  const distance = volumes.reduce((sum, w) => sum + (w?.distance ?? 0), 0);
  const thisWeek = start === DateTime.local().startOf("week").toISODate();
  const history = data.weekly_tss.slice(0, data.weekly_tss.length - tss.length).slice(-3);
  return (
    <Paper variant="outlined" sx={panel}>
      <Box sx={row}>
        <Typography variant="h5" component="h2">
          Weekly training
        </Typography>
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
          <IconButton
            aria-label="Previous week"
            disabled={index === 0}
            onClick={() => select(tss[index - 1].week_start)}
          >
            <ChevronLeft />
          </IconButton>
          <Select
            size="small"
            inputProps={{ "aria-label": "Training week" }}
            value={start}
            onChange={(e) => select(e.target.value)}
            sx={{ fontSize: 14, "& .MuiSelect-select": { py: 0.75 } }}
            MenuProps={{ slotProps: { paper: { sx: { maxHeight: 320 } } } }}
          >
            {tss
              .slice()
              .reverse()
              .map((w) => (
                <MenuItem key={w.week_start} value={w.week_start}>
                  {weekLabel(w.week_start)}
                </MenuItem>
              ))}
          </Select>
          <IconButton
            aria-label="Next week"
            disabled={index === tss.length - 1}
            onClick={() => select(tss[index + 1].week_start)}
          >
            <ChevronRight />
          </IconButton>
        </Box>
      </Box>
      <Typography variant="body2" sx={{ mt: 0.5 }}>
        Select a bar in any chart to explore that week.
      </Typography>
      <Box sx={{ ...row, my: 1.75, px: 1.5, py: 1, bgcolor: "#f3f6fa", borderRadius: 1.5 }}>
        <Box
          aria-live="polite"
          sx={{
            ...row,
            justifyContent: "flex-start",
            columnGap: { xs: 1.5, sm: 3 },
            fontSize: { xs: 14, sm: 16 },
            fontWeight: 600,
          }}
        >
          {thisWeek && (
            <Typography variant="body2" sx={{ color: "#566375", width: { xs: "100%", sm: "auto" } }}>
              This week so far
            </Typography>
          )}
          <span>{duration(hours)}</span>
          <span>{distance.toFixed(2)} km</span>
          <span>{Math.round(tss[index].total_tss)} TSS</span>
        </Box>
        <Button
          component={Link}
          to={`/activities?view=list&from=${start}&to=${end}`}
          sx={{ color: "#a53b0e", px: 0, py: 0.5, textTransform: "none" }}
        >
          View workouts →
        </Button>
      </Box>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "minmax(0,1fr)", md: "repeat(2,minmax(0,1fr))" },
          gap: { xs: 2, md: 4 },
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <WeeklyMetricsCharts
            weeklyRunning={running}
            weeklyCycling={cycling}
            weeklySwimming={swimming}
            {...selection}
          />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <TSSChart weeklyTss={tss} history={history} {...selection} />
        </Box>
      </Box>
      {!!zones.length && (
        <Box sx={{ borderTop: 1, borderColor: "divider", mt: 2, pt: 2 }}>
          <WeeklyZonesCharts weeklyZones={zones} {...selection} />
        </Box>
      )}
    </Paper>
  );
}

export default function Fitness() {
  const [params, setParams] = useSearchParams();
  const range = (Object.keys(ranges) as DateRangeOption[]).find((r) => r === params.get("range")) ?? "1y";
  const user = useAuthStore((s) => s.user?.id);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const scoresQuery = useQuery({
    queryKey: ["fitness", "scores", user, zone],
    queryFn: () => fetchFitnessScores(zone),
  });
  const zonesQuery = useQuery({ queryKey: ["fitness", "zones", user, zone], queryFn: () => fetchFitnessZones(zone) });
  const ftpQuery = useQuery({ queryKey: ["fitness", "ftp", user], queryFn: fetchFitnessFtp });
  const update = (range: DateRangeOption, week?: string) => {
    setParams(week ? { range, week } : { range }, { replace: true, preventScrollReset: true });
  };
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 2 }}>
      <Box sx={row}>
        <Typography variant="h3" component="h1" sx={{ fontWeight: 700, fontSize: { xs: 22, md: 28 } }}>
          Fitness
        </Typography>
        <DateSelector selectedRange={range} onChange={(r) => update(r)} />
      </Box>
      <QueryBoundary
        query={scoresQuery}
        loadingMessage="Loading fitness data..."
        skeleton={
          <>
            <SkeletonStats />
            <SkeletonChart />
          </>
        }
      >
        {(data) => {
          if (!data.scores || !data.weekly_tss) return <Alert severity="info">No fitness data available</Alert>;
          const scores = filterDataByDateRange(data.scores, range);
          const zones = filterWeeklyDataByDateRange(zonesQuery.data?.weekly_zones ?? [], range);
          const hasTraining =
            scores.some((s) => s.overall > 0) ||
            [data.weekly_running, data.weekly_cycling, data.weekly_swimming].some((group) =>
              filterWeeklyDataByDateRange(group, range).some((w) => w.time > 0 || w.distance > 0),
            ) ||
            filterWeeklyDataByDateRange(data.weekly_tss, range).some((w) => w.total_tss > 0);
          if (!hasTraining)
            return (
              <Paper variant="outlined" sx={panel}>
                <Typography variant="h5" component="h2">
                  No training in this period
                </Typography>
                <Typography variant="body2">
                  Choose a longer range or upload a workout to see your fitness trend.
                </Typography>
                <Button component={Link} to="/upload" sx={{ color: "#a53b0e", px: 0 }}>
                  Upload a workout
                </Button>
              </Paper>
            );
          return (
            <>
              <Paper variant="outlined" sx={panel}>
                <FitnessScoreChart key={range} scores={scores} />
              </Paper>
              <WeeklyTraining
                data={data}
                range={range}
                zones={zones}
                week={params.get("week")}
                select={(date) => update(range, date)}
              />
              {zonesQuery.isPending && <Typography role="status">Loading training zones…</Typography>}
              {zonesQuery.error && (
                <Alert
                  severity="warning"
                  action={
                    <Button color="inherit" onClick={() => zonesQuery.refetch()}>
                      Retry
                    </Button>
                  }
                >
                  Couldn’t load training zones.
                </Alert>
              )}
            </>
          );
        }}
      </QueryBoundary>
      <QueryBoundary
        query={ftpQuery}
        loadingMessage="Loading FTP data..."
        errorMessage="Couldn’t load cycling FTP."
        skeleton={<Typography>Loading cycling FTP…</Typography>}
      >
        {(data) => {
          const ftp = filterDataByDateRange(data.ftp, range);
          return ftp.length ? (
            <Paper variant="outlined" sx={panel}>
              <FTPChart ftp={ftp} />
            </Paper>
          ) : null;
        }}
      </QueryBoundary>
    </Box>
  );
}
