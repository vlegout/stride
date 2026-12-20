import { useQuery } from "@tanstack/react-query";
import { fetchWeeks } from "../api";
import { useAuthStore } from "../store";
import { Box, Alert, CircularProgress } from "@mui/material";

import HomePageView from "../components/HomePageView";
import { useHomeActivities } from "../hooks";

const Home = () => {
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading, isError, error } = useHomeActivities();

  const { user } = useAuthStore();
  const weeks = useQuery({ queryKey: ["weeks", "dashboard", user?.id], queryFn: () => fetchWeeks(0, 5) });
  const enabled = weeks.data?.weeks
    .flatMap((w) => w.activities)
    .filter(
      (a) =>
        !user ||
        user[
          a.sport === "cycling" ? "cycling_enabled" : a.sport === "running" ? "running_enabled" : "swimming_enabled"
        ],
    );
  if (isLoading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", mt: 4 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (isError) {
    return (
      <Box sx={{ mt: 2 }}>
        <Alert severity="error">Error loading activities: {error?.message ?? "Unknown error"}</Alert>
      </Box>
    );
  }

  const allActivities = data?.pages.flatMap((page) => page.activities) ?? [];

  return (
    <HomePageView
      activities={allActivities}
      calendar={enabled ?? []}
      calendarState={weeks.isError ? "error" : weeks.isPending ? "loading" : "ready"}
      hasMore={hasNextPage ?? false}
      isLoadingMore={isFetchingNextPage}
      onLoadMore={() => fetchNextPage()}
    />
  );
};

export default Home;
