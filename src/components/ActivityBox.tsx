import { Alert, Box, Button, IconButton, Paper, Typography } from "@mui/material";
import EditIcon from "@mui/icons-material/Edit";
import EmojiEvents from "@mui/icons-material/EmojiEvents";
import { useState } from "react";
import { Link } from "react-router-dom";
import type { Activity, WeeklyActivitySummary } from "../types";
import { clock, formatDateTime, formatDistance, formatSpeed } from "../utils";
import ActivityLogo from "./ActivityLogo";
import { ActivityDescription } from "./ActivityDescription";
import { useUpdateActivity } from "../hooks/useActivityData";
import { EffortBadge, EffortSelector } from "./PerceivedEffort";
import EditActivityModal from "./EditActivityModal";

export function RoutePreview({
  activity: a,
  small = false,
}: {
  activity: Pick<Activity, "sport" | "tracepoints" | "route">;
  small?: boolean;
}) {
  const points = a.route?.length
    ? a.route.map(([lon, lat]) => [lon, -lat])
    : (a.tracepoints?.flatMap((p) => (p.lat != null && p.lon != null ? [[p.lon, -p.lat]] : [])) ?? []);
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  const skew = Math.cos((y * Math.PI) / 180);
  const path = points.map(([lon, lat]) => [(lon - x) * skew, lat - y]);
  const width = (Math.max(...xs) - x) * skew,
    height = Math.max(...ys) - y;
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: small ? 58 : { xs: 54, sm: 88 },
        height: small ? 44 : { xs: 54, sm: 66 },
        flexShrink: 0,
        bgcolor: "#eff3f6",
        borderRadius: 1.5,
      }}
    >
      {points.length > 1 && width > 0 && height > 0 ? (
        <svg
          role="img"
          aria-label={`${a.sport} route`}
          width="84%"
          height="80%"
          viewBox={`0 0 ${width} ${height}`}
          style={{ overflow: "visible" }}
        >
          <polyline
            points={path.join(" ")}
            fill="none"
            stroke="#2869ac"
            strokeWidth="2"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      ) : (
        <ActivityLogo sport={a.sport} width={28} />
      )}
    </Box>
  );
}

export function ActivityRow({
  activity: a,
}: {
  activity: WeeklyActivitySummary & Pick<Activity, "notifications" | "notification_count" | "tracepoints" | "route">;
}) {
  const count = a.notifications?.length || a.notification_count;
  return (
    <Box
      component={Link}
      to={`/activities/${a.id}`}
      sx={{
        display: "flex",
        alignItems: "center",
        gap: { xs: 1.5, sm: 2 },
        py: 1.75,
        px: { xs: 1.5, sm: 2.5 },
        color: "inherit",
        textDecoration: "none",
        "&:hover": { bgcolor: "#fff6f1" },
        "& + &": { borderTop: "1px solid", borderColor: "divider" },
      }}
    >
      <RoutePreview activity={a} />
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography variant="caption" sx={{ textTransform: "capitalize" }}>
          {a.sport} ·{" "}
          {new Date(a.start_time * 1000).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
            year: "numeric",
          })}
          {a.race ? " · Race" : ""}
        </Typography>
        <Box sx={{ display: "flex", alignItems: "center", columnGap: 0.75, flexWrap: "wrap" }}>
          <Typography noWrap sx={{ fontWeight: 650 }}>
            {a.title}
          </Typography>
          <EffortBadge value={a.perceived_effort} />
        </Box>
        <Typography variant="body2" sx={{ fontVariantNumeric: "tabular-nums" }}>
          {formatDistance(a.total_distance)} · {clock(a.total_timer_time)}
          {a.avg_speed ? ` · ${formatSpeed(a.avg_speed, a.sport)}` : ""}
        </Typography>
      </Box>
      {!!count && (
        <Box sx={{ display: "flex", gap: 0.5, alignItems: "center", fontSize: 13 }}>
          <EmojiEvents sx={{ color: "#b56c02", fontSize: 18 }} />
          {count}
        </Box>
      )}
      <Typography aria-hidden sx={{ color: "text.secondary", display: { xs: "none", sm: "block" } }}>
        →
      </Typography>
    </Box>
  );
}

type Metric = [string, number | string | null, string?];
function Details({ groups }: { groups: Record<string, Metric[]> }) {
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "repeat(2,minmax(0,1fr))", md: "repeat(4,minmax(0,1fr))" },
        gap: { xs: 1, md: 3 },
        mt: 2,
      }}
    >
      {Object.entries(groups).map(([group, rows]) => {
        const metrics = rows.filter(([, v]) => v != null && v !== "");
        return (
          metrics.length > 0 && (
            <Box
              component="details"
              key={group}
              sx={{
                "&[open]": { gridColumn: { xs: "1/-1", sm: "auto" } },
                "& summary": { cursor: "pointer", fontSize: 14, fontWeight: 600, py: 1 },
                "& summary::marker": { color: "#c64b17" },
              }}
            >
              <summary>{group}</summary>
              {metrics.map(([label, value, unit]) => (
                <Box key={label} sx={{ display: "flex", justifyContent: "space-between", gap: 1, py: 0.5 }}>
                  <Typography variant="body2">{label}</Typography>
                  <Typography variant="body2" color="text.primary" sx={{ overflowWrap: "anywhere" }}>
                    {value}
                    {unit}
                  </Typography>
                </Box>
              ))}
            </Box>
          )
        );
      })}
    </Box>
  );
}

const ActivityBox = ({ activity: a, isDetailed = false }: { activity: Activity; isDetailed?: boolean }) => {
  return isDetailed ? <ActivityDetail activity={a} key={a.id} /> : <ActivityRow activity={a} />;
};

function ActivityDetail({ activity: a }: { activity: Activity }) {
  const [edit, setEdit] = useState<"activity" | "description" | null>(null);
  const rating = useUpdateActivity(a.id);
  const cycling = a.sport === "cycling",
    pool = a.sport === "swimming";
  const primary: Metric[] = [
    ["Distance", pool ? `${Math.round(a.total_distance)} m` : formatDistance(a.total_distance)],
    ["Time", clock(a.total_timer_time)],
    [cycling ? "Avg speed" : "Avg pace", formatSpeed(a.avg_speed, a.sport, "—")],
    cycling && a.avg_power
      ? ["Avg power", Math.round(a.avg_power), " W"]
      : pool && a.num_lengths
        ? ["Lengths", a.num_lengths]
        : ["Avg heart rate", a.avg_heart_rate || null, " bpm"],
  ];
  return (
    <>
      <Box sx={{ display: "flex", gap: 1.5, alignItems: "center", mb: 2 }}>
        <ActivityLogo sport={a.sport} width={32} />
        <Box sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
          <Typography component="h1" variant="h3" sx={{ fontSize: { xs: 22, md: 30 } }}>
            {a.title}
          </Typography>
          <Typography variant="body2">
            {[
              a.sport[0].toUpperCase() + a.sport.slice(1),
              a.race ? "Race" : null,
              formatDateTime(a.start_time),
              a.city,
              a.country,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Typography>
        </Box>
        <IconButton
          aria-label="Edit activity"
          disabled={rating.isPending}
          onClick={() => {
            rating.reset();
            setEdit("activity");
          }}
        >
          <EditIcon fontSize="small" />
        </IconButton>
      </Box>
      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, pb: { xs: 1, sm: 1.5 }, borderRadius: 2, mb: 2 }}>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", sm: "repeat(4,1fr)" }, gap: 2 }}>
          {primary.map(([label, value, unit]) => (
            <Box key={label}>
              <Typography variant="body2">{label}</Typography>
              <Typography
                component="div"
                sx={{ fontWeight: 650, fontSize: { xs: 21, md: 30 }, letterSpacing: "-.035em" }}
              >
                {value == null ? "—" : value}
                {value != null && unit}
              </Typography>
            </Box>
          ))}
        </Box>
        <Details
          groups={{
            Performance: [
              ["Elapsed", clock(a.total_elapsed_time)],
              ["Ascent", a.total_ascent, " m"],
              ["Calories", a.total_calories, " kcal"],
              ["Avg cadence", a.avg_cadence, " rpm"],
              ["Max cadence", a.max_cadence, " rpm"],
              ["Avg power", a.avg_power, " W"],
              ["Max power", a.max_power, " W"],
              ["Normalized power", a.np_power, " W"],
              ["TSS", a.training_stress_score],
              ["Intensity factor", a.intensity_factor],
              ["Training effect", a.total_training_effect],
            ],
            "Heart rate": [
              ["Average", a.avg_heart_rate || null, " bpm"],
              ["Maximum", a.max_heart_rate || null, " bpm"],
            ],
            Environment: [
              ["Average", a.avg_temperature, "°C"],
              ["Minimum", a.min_temperature, "°C"],
              ["Maximum", a.max_temperature, "°C"],
              ["Pool length", a.pool_length, " m"],
              ["Lengths", a.num_lengths],
            ],
            Equipment: [["Device", a.device]],
          }}
        />
        <Box sx={{ borderTop: 1, borderColor: "divider", mt: 1, pt: 1.5, pb: 0.5 }}>
          <EffortSelector
            value={rating.isPending ? (rating.variables.perceived_effort ?? null) : (a.perceived_effort ?? null)}
            saving={rating.isPending}
            disabled={rating.isPending}
            onChange={(perceived_effort) => rating.mutate({ perceived_effort })}
          />
          {rating.isError && (
            <Alert severity="error" onClose={() => rating.reset()} sx={{ mt: 1 }}>
              Couldn’t save your effort. Select a rating to try again.
            </Alert>
          )}
        </Box>
        {a.description?.trim() ? (
          <ActivityDescription key={a.description} text={a.description} />
        ) : (
          <Button
            disabled={rating.isPending}
            onClick={() => {
              rating.reset();
              setEdit("description");
            }}
            sx={{ color: "#a53b0e", textTransform: "none", px: 0 }}
          >
            Add description
          </Button>
        )}
      </Paper>
      {edit && (
        <EditActivityModal
          key={a.id}
          open
          focusDescription={edit === "description"}
          onClose={() => setEdit(null)}
          activity={a}
        />
      )}
    </>
  );
}
export default ActivityBox;
