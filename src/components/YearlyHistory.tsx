import { Box, Button, Paper, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import ChevronRight from "@mui/icons-material/ChevronRight";
import { Link, useSearchParams } from "react-router-dom";
import type { Sport, YearsStatistics } from "../types";
import { panel, row, scoreColors, scoreLabels, sportKeys } from "./fitness";

export const count = (value: number) => value.toLocaleString("en-US");
export const distance = (metres: number) =>
  `${(metres / 1000).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km`;

const toggleStyle = {
  "& button": { textTransform: "none", px: 1.25, py: 0.75, fontSize: 13 },
  "& button.Mui-selected": { color: "#993906", bgcolor: "#ffede3" },
};

export default function YearlyHistory({ years, sports }: { years: YearsStatistics[]; sports: Sport[] }) {
  const [params, setParams] = useSearchParams();
  const sport = sports.find((s) => s === params.get("sport"));
  const byCount = params.get("metric") === "activities";
  const expanded = params.get("years") === "all";
  const metric = byCount ? "n_activities" : "total_distance";
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true, preventScrollReset: true });
  };
  const history = years
    .map(({ year, statistics }) => {
      const segments = (sport ? [sport] : sportKeys).map((key) => statistics.find((stat) => stat.sport === key));
      const n_activities = segments.reduce((n, stat) => n + (stat?.n_activities ?? 0), 0);
      const total_distance = segments.reduce((n, stat) => n + (stat?.total_distance ?? 0), 0);
      return { year, segments, n_activities, total_distance };
    })
    .filter((item) => item.n_activities > 0)
    .sort((a, b) => b.year - a.year);
  const max = Math.max(0, ...history.map((item) => item[metric]));
  const currentYear = new Date().getFullYear();
  const visible = expanded ? history : history.slice(0, 5);
  const hiddenBest =
    max > 0 && !visible.some((item) => item[metric] === max) && history.find((item) => item[metric] === max);
  return (
    <Paper variant="outlined" sx={panel}>
      <Box sx={row}>
        <Typography variant="h5" component="h2">
          Yearly history
        </Typography>
        <ToggleButtonGroup
          size="small"
          exclusive
          aria-label="Compare years by"
          value={metric}
          onChange={(_, v) => {
            if (v) update("metric", v === "n_activities" ? "activities" : "");
          }}
          sx={toggleStyle}
        >
          <ToggleButton value="total_distance">Distance</ToggleButton>
          <ToggleButton value="n_activities">Activities</ToggleButton>
        </ToggleButtonGroup>
      </Box>
      <Box role="group" aria-label="Filter by sport" sx={{ display: "flex", gap: 0.5, flexWrap: "wrap", my: 1.5 }}>
        {(["all", ...sports] as const).map((key) => (
          <Button
            key={key}
            size="small"
            aria-pressed={key === (sport ?? "all")}
            onClick={() => update("sport", key === "all" ? "" : key)}
            sx={{
              minWidth: 0,
              gap: 0.6,
              px: { xs: 0.75, sm: 1.25 },
              py: 0.75,
              fontSize: 13,
              textTransform: "none",
              borderRadius: 1.5,
              color: "#475569",
              '&[aria-pressed="true"]': { bgcolor: "#edf1f6", color: "#192432", fontWeight: 700 },
            }}
          >
            {key !== "all" && (
              <Box component="span" sx={{ width: 9, height: 9, borderRadius: "50%", bgcolor: scoreColors[key] }} />
            )}
            {key === "all" ? "All" : scoreLabels[key]}
          </Button>
        ))}
      </Box>
      {!sport && sports.length < sportKeys.length && (
        <Typography variant="body2">Grey bars include workouts from hidden sports.</Typography>
      )}
      {!history.length ? (
        <Typography variant="body2">No activities recorded for this selection.</Typography>
      ) : (
        <>
          {visible.map((item) => {
            const { year, n_activities, total_distance } = item;
            const best = max > 0 && item[metric] === max && history.length > 1;
            const query = new URLSearchParams({ view: "list", from: `${year}-01-01`, to: `${year}-12-31` });
            if (sport) query.set("sport", sport);
            return (
              <Box
                component={Link}
                to={`/activities?${query}`}
                key={year}
                sx={{
                  display: "grid",
                  alignItems: "center",
                  gridTemplateColumns: "minmax(0,1fr) auto",
                  gap: 0.5,
                  borderTop: "1px solid #edf0f4",
                  py: 1.35,
                  px: 0.25,
                  color: "text.primary",
                  textDecoration: "none",
                  "&:hover, &:focus-visible": { bgcolor: "#fafbfd", "& svg": { color: "#a53b0e" } },
                }}
              >
                <Box>
                  <Box sx={{ ...row, rowGap: 0.3 }}>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                      <Typography component="span" sx={{ fontSize: 15, fontWeight: 700 }}>
                        {year}
                      </Typography>
                      {year === currentYear && (
                        <Typography variant="caption" color="text.secondary">
                          YTD
                        </Typography>
                      )}
                      {best && (
                        <Typography
                          variant="caption"
                          sx={{ color: "#993906", bgcolor: "#fff0e8", px: 0.75, borderRadius: 1, fontWeight: 600 }}
                        >
                          Best
                        </Typography>
                      )}
                    </Box>
                    <Box
                      sx={{
                        ...row,
                        columnGap: 1.25,
                        "@media (max-width: 430px)": {
                          flexDirection: "column",
                          alignItems: "flex-end",
                          rowGap: 0,
                          "& strong": { order: -1 },
                        },
                        fontSize: 13,
                        color: "text.secondary",
                        "& strong": { fontSize: 14, color: "text.primary" },
                      }}
                    >
                      <Box component={byCount ? "strong" : "span"}>
                        {count(n_activities)} {n_activities === 1 ? "activity" : "activities"}
                      </Box>
                      <Box component={byCount ? "span" : "strong"}>{distance(total_distance)}</Box>
                    </Box>
                  </Box>
                  <Box
                    sx={{
                      height: 9,
                      display: "flex",
                      borderRadius: 2,
                      overflow: "hidden",
                      bgcolor: "#eef1f5",
                      mt: 0.75,
                    }}
                    aria-hidden="true"
                  >
                    {item.segments.map(
                      (stat) =>
                        stat &&
                        stat[metric] > 0 && (
                          <Box
                            key={stat.sport}
                            sx={{
                              width: `${(100 * stat[metric]) / max}%`,
                              bgcolor: sports.includes(stat.sport) ? scoreColors[stat.sport] : "#94a3b8",
                            }}
                          />
                        ),
                    )}
                  </Box>
                </Box>
                <ChevronRight sx={{ fontSize: 18, color: "text.secondary" }} />
              </Box>
            );
          })}
          <Box sx={{ ...row, mt: 0.5 }}>
            <Typography variant="caption" color="text.secondary">
              {hiddenBest
                ? `Best year was ${hiddenBest.year} · ${byCount ? `${count(max)} activities` : distance(max)}`
                : "Select a year to view its workouts."}
            </Typography>
            {history.length > 5 && (
              <Button
                size="small"
                sx={{ color: "#a53b0e", textTransform: "none" }}
                onClick={() => update("years", expanded ? "" : "all")}
              >
                {expanded ? "Show recent years" : `Show all ${history.length} years`}
              </Button>
            )}
          </Box>
        </>
      )}
    </Paper>
  );
}
