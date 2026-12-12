import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import Box from "@mui/material/Box";
import { Link as MuiLink } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import useMediaQuery from "@mui/material/useMediaQuery";
import { Chart as ChartJS, CategoryScale, LinearScale, LineElement, PointElement, Tooltip, Legend } from "chart.js";

import { fetchBestPerformances } from "../api";
import { formatDistance, formatDuration } from "../utils";
import { useBestStore } from "../store";
import QueryBoundary from "../components/QueryBoundary";
import PerformanceFilters from "../components/PerformanceFilters";
import PowerProfileComparison from "../components/PowerProfileComparison";
import { PageHeader, DataTable, SectionContainer, SkeletonTable, type Column } from "../components/ui";

ChartJS.register(CategoryScale, LinearScale, LineElement, PointElement, Tooltip, Legend);

const Best = () => {
  const {
    sport,
    distance: selectedDistance,
    time: selectedTime,
    year: selectedYear,
    setSport,
    setDistance: setSelectedDistance,
    setTime: setSelectedTime,
    setYear: setSelectedYear,
  } = useBestStore();

  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));

  const query = useQuery({
    queryKey: ["best", sport, selectedDistance, selectedTime, selectedYear],
    queryFn: () =>
      fetchBestPerformances(
        sport,
        sport === "cycling" ? selectedDistance : undefined,
        sport === "running" ? selectedTime : undefined,
        selectedYear === "all" ? undefined : Number(selectedYear),
      ),
  });

  const longest = (sport === "cycling" ? selectedDistance : selectedTime) === "longest";
  const columns: Column[] = [
    {
      id: "rank",
      label: "#",
      width: "10%",
      align: "center" as const,
    },
    {
      id: "value",
      label: longest ? "Distance" : sport === "cycling" ? "Power (W)" : "Time",
      width: "20%",
      align: "center" as const,
    },
    {
      id: "activity_title",
      label: "Activity",
      width: "35%",
      render: (value, row) => (
        <MuiLink component={Link} to={`/activities/${row.id}`}>
          {value as string}
        </MuiLink>
      ),
    },
    {
      id: "activity_date",
      label: "Date",
      width: "20%",
      align: "center" as const,
    },
    {
      id: "activity_detail",
      label: longest ? "Duration" : "Distance",
      width: "15%",
      align: "center" as const,
    },
  ];

  return (
    <Box sx={{ width: "100%" }}>
      <PageHeader title="Best Performances" />

      <SectionContainer maxWidth={{ xs: "100%", sm: "800px", md: "1000px" }} centered variant="paper">
        <PerformanceFilters
          sport={sport}
          selectedDistance={selectedDistance}
          selectedTime={selectedTime}
          selectedYear={selectedYear}
          onSportChange={setSport}
          onDistanceChange={setSelectedDistance}
          onTimeChange={setSelectedTime}
          onYearChange={setSelectedYear}
        />

        <QueryBoundary
          query={query}
          loadingMessage="Loading best performances..."
          skeleton={<SkeletonTable rows={10} />}
        >
          {(data) => {
            const rows =
              data?.performances.map((performance, index) => ({
                id: performance.activity.id,
                rank: index + 1,
                value: longest
                  ? formatDistance(performance.value)
                  : sport === "cycling"
                    ? `${Math.round(performance.value)} W`
                    : formatDuration(performance.value),
                activity_title: performance.activity.title,
                activity_date: new Date(performance.activity.start_time * 1000).toLocaleDateString(),
                activity_detail: longest
                  ? formatDuration(performance.activity.total_timer_time)
                  : formatDistance(performance.activity.total_distance),
              })) || [];

            return (
              <DataTable
                columns={columns}
                rows={rows}
                minWidth={isMobile ? 400 : 700}
                responsive
                emptyMessage={`No ${sport} performances found`}
              />
            );
          }}
        </QueryBoundary>
      </SectionContainer>

      <SectionContainer maxWidth={{ xs: "100%", sm: "800px", md: "1000px" }} centered variant="paper">
        <PowerProfileComparison />
      </SectionContainer>
    </Box>
  );
};

export default Best;
