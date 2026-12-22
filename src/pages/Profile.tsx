import { useQuery } from "@tanstack/react-query";
import { Avatar, Box, Button, Paper, Typography } from "@mui/material";
import SettingsOutlined from "@mui/icons-material/SettingsOutlined";
import DirectionsRun from "@mui/icons-material/DirectionsRun";
import DirectionsBike from "@mui/icons-material/DirectionsBike";
import Pool from "@mui/icons-material/Pool";
import ChevronRight from "@mui/icons-material/ChevronRight";
import { DateTime } from "luxon";
import { Link } from "react-router-dom";
import { fetchProfile } from "../api";
import { useAuthStore } from "../store";
import type { Profile as ProfileData, Sport, User } from "../types";
import QueryBoundary from "../components/QueryBoundary";
import TrainingConsistency from "../components/TrainingConsistency";
import ZoneTables from "../components/ZoneTables";
import YearlyHistory, { distance, count } from "../components/YearlyHistory";
import { panel, row, scoreColors, scoreLabels, sportKeys } from "../components/fitness";

const icons = { running: DirectionsRun, cycling: DirectionsBike, swimming: Pool };

function Overview({ data, user, sports }: { data: ProfileData; user: User | null; sports: Sport[] }) {
  const name = [user?.first_name, user?.last_name].filter(Boolean).join(" ");
  const initials = `${user?.first_name?.[0] ?? ""}${user?.last_name?.[0] ?? ""}`;
  const joined = user?.created_at ? DateTime.fromISO(user.created_at) : null;
  const totals = {
    running: { count: data.run_n_activities, distance: data.run_total_distance },
    cycling: { count: data.cycling_n_activities, distance: data.cycling_total_distance },
    swimming: { count: data.swimming_n_activities, distance: data.swimming_total_distance },
  };
  return (
    <Paper variant="outlined" sx={panel}>
      <Box sx={{ ...row, gap: 2 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, minWidth: 0 }}>
          <Avatar
            src={user?.google_picture || ""}
            alt=""
            sx={{ width: 56, height: 56, fontWeight: 700, color: "#a53b0e", bgcolor: "#ffede3" }}
          >
            {initials || "S"}
          </Avatar>
          <Box sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
            <Typography variant="h5" component="h2">
              {name || user?.email || "My profile"}
            </Typography>
            {joined?.isValid && (
              <Typography variant="body2" color="text.secondary">
                Member since {joined.toFormat("MMMM yyyy")}
              </Typography>
            )}
          </Box>
        </Box>
        <Box sx={{ display: "flex", columnGap: { xs: 2, sm: 4 }, rowGap: 1, flexWrap: "wrap" }}>
          <Box>
            <Typography variant="body2" color="text.secondary">
              Lifetime activities
            </Typography>
            <Typography sx={{ fontSize: { xs: 22, sm: 26 }, fontWeight: 700 }}>{count(data.n_activities)}</Typography>
          </Box>
          <Box>
            <Typography variant="body2" color="text.secondary">
              Lifetime distance
            </Typography>
            <Typography sx={{ fontSize: { xs: 22, sm: 26 }, fontWeight: 700 }}>
              {distance(data.run_total_distance + data.cycling_total_distance + data.swimming_total_distance)}
            </Typography>
          </Box>
        </Box>
      </Box>
      {data.n_activities ? (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: `repeat(${sports.length}, minmax(0, 1fr))` },
            mt: 2,
            gap: { xs: 1, sm: 1.5 },
          }}
        >
          {sports.map((sport) => {
            const Icon = icons[sport];
            const stats = totals[sport];
            const color = scoreColors[sport];
            return (
              <Box
                key={sport}
                component={Link}
                to={`/activities?view=list&sport=${sport}`}
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1,
                  background: `${color}0d`,
                  border: "1px solid",
                  borderColor: `${color}36`,
                  borderRadius: 1.5,
                  px: { xs: 1, sm: 1.5 },
                  py: 1.25,
                  color: "text.primary",
                  textDecoration: "none",
                  "&:hover, &:focus-visible": { borderColor: color },
                }}
              >
                <Icon sx={{ color, fontSize: 24 }} />
                <Box
                  sx={{
                    ...row,
                    flex: 1,
                    columnGap: 1,
                    rowGap: 0.25,
                    "@media(max-width:355px), (min-width:600px) and (max-width:1060px)": {
                      flexDirection: "column",
                      alignItems: "flex-start",
                    },
                  }}
                >
                  <Box>
                    <Typography sx={{ fontSize: 14, fontWeight: 600 }}>{scoreLabels[sport]}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {count(stats.count)} {stats.count === 1 ? "activity" : "activities"}
                    </Typography>
                  </Box>
                  <Typography sx={{ fontWeight: 700, fontSize: { xs: 14, md: 17 } }}>
                    {distance(stats.distance)}
                  </Typography>
                </Box>
                <ChevronRight sx={{ color: "text.secondary", fontSize: 18 }} />
              </Box>
            );
          })}
        </Box>
      ) : (
        <Box sx={{ mt: 2 }}>
          <Typography variant="body2">Upload your first workout to start your training history.</Typography>
          <Button component={Link} to="/upload" sx={{ color: "#a53b0e", px: 0 }}>
            Upload a workout
          </Button>
        </Box>
      )}
    </Paper>
  );
}

export default function Profile() {
  const user = useAuthStore((s) => s.user);
  const sports = sportKeys.filter((sport) => user?.[`${sport}_enabled`] !== false);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const query = useQuery({ queryKey: ["profile", user?.id, zone], queryFn: () => fetchProfile(zone) });
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 2 }}>
      <Box sx={row}>
        <Typography variant="h3" component="h1" sx={{ fontWeight: 700, fontSize: { xs: 22, md: 28 } }}>
          Profile
        </Typography>
        <Button
          component={Link}
          to="/settings"
          startIcon={<SettingsOutlined />}
          sx={{ color: "#a53b0e", textTransform: "none" }}
        >
          Settings
        </Button>
      </Box>
      <QueryBoundary query={query} loadingMessage="Loading profile..." errorMessage="Couldn’t load your profile.">
        {(data) => (
          <>
            <Overview data={data} user={user} sports={sports} />
            {data.n_activities > 0 && <TrainingConsistency years={data.years} sports={sports} zone={zone} />}
            <Box
              sx={{
                display: "grid",
                gap: 2,
                alignItems: "start",
                gridTemplateColumns: {
                  xs: "minmax(0,1fr)",
                  md: data.n_activities ? "minmax(0, 1.65fr) minmax(335px, 1fr)" : "minmax(0,1fr)",
                },
              }}
            >
              {data.n_activities > 0 && <YearlyHistory years={data.years} sports={sports} />}
              <Paper variant="outlined" sx={panel}>
                <ZoneTables zones={data.zones} />
                {!!data.zones.length && (
                  <Button component={Link} to="/fitness" sx={{ color: "#a53b0e", mt: 1, px: 0, textTransform: "none" }}>
                    Explore fitness →
                  </Button>
                )}
              </Paper>
            </Box>
          </>
        )}
      </QueryBoundary>
    </Box>
  );
}
