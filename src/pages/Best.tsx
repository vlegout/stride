import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import Box from "@mui/material/Box";
import { Typography } from "@mui/material";
import { Line } from "react-chartjs-2";

import { Chart as ChartJS, CategoryScale, LinearScale, LineElement, PointElement, Tooltip, Legend } from "chart.js";

import { fetchBestPerformances } from "../api";
import { formatDistance, clock } from "../utils";
import { useBestStore } from "../store";
import QueryBoundary from "../components/QueryBoundary";
import PerformanceFilters from "../components/PerformanceFilters";
import PowerProfileComparison from "../components/PowerProfileComparison";
import { PageHeader, SectionContainer, SkeletonTable } from "../components/ui";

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
  const target =
    sport === "cycling"
      ? Number(selectedDistance) * 60
      : selectedTime === "21.098"
        ? 21097.5
        : Number(selectedTime) * 1000;
  const format = (value: number) =>
    longest ? formatDistance(value) : sport === "cycling" ? `${Math.round(value)} W` : clock(value);
  const date = (seconds: number) =>
    new Date(seconds * 1000).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  return (
    <Box sx={{ width: "100%" }}>
      <PageHeader title="Records" />

      <SectionContainer maxWidth={{ xs: "100%", sm: "800px", md: "1000px" }} centered variant="paper" spacing="compact">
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
            if (!data.performances.length) return <Typography>No {sport} performances found</Typography>;
            const series = data.progression ?? [];
            const first = data.performances[0];
            return (
              <>
                <Box sx={{ textAlign: "left", mb: 2 }}>
                  <Typography variant="overline">
                    {selectedYear === "all" ? "All-time best" : `${selectedYear} best`}
                  </Typography>
                  <Typography variant="h2" component="p">
                    {format(first.value)}
                  </Typography>
                  <Typography variant="body2">
                    {date(first.activity.start_time)} · {first.activity.title}
                  </Typography>
                  {series.length > 1 && (
                    <Box sx={{ height: 210, mt: 2 }}>
                      <Line
                        role="img"
                        aria-label="Record progression"
                        data={{
                          datasets: [
                            {
                              label: "Record",
                              data: series.map((p) => ({ x: p.start_time, y: p.value })),
                              borderColor: "#275f93",
                              pointBackgroundColor: "#ff6b35",
                              pointRadius: 4,
                              borderWidth: 2,
                              stepped: "after",
                            },
                          ],
                        }}
                        options={{
                          maintainAspectRatio: false,
                          scales: {
                            x: {
                              type: "linear",
                              ticks: { maxTicksLimit: 5, callback: (n) => date(Number(n)) },
                              grid: { display: false },
                            },
                            y: {
                              reverse: !longest && sport === "running",
                              ticks: { callback: (n) => format(Number(n)) },
                            },
                          },
                          plugins: {
                            legend: { display: false },
                            tooltip: {
                              callbacks: {
                                title: (items) => date(items[0].parsed.x ?? 0),
                                label: (item) => format(item.parsed.y ?? 0),
                              },
                            },
                          },
                        }}
                      />
                    </Box>
                  )}
                </Box>
                {data.performances.map(({ activity: a, value }, idx) => (
                  <Box
                    key={a.id}
                    component={Link}
                    to={`/activities/${a.id}${longest ? "" : `?effort=${target}`}`}
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      gap: { xs: 1, sm: 2 },
                      textAlign: "left",
                      py: 1.75,
                      px: 1,
                      borderTop: "1px solid",
                      borderColor: "divider",
                      color: "inherit",
                      textDecoration: "none",
                      "&:hover": { bgcolor: "#fff5ef" },
                    }}
                  >
                    <Typography variant="body2" sx={{ width: 24 }}>
                      #{idx + 1}
                    </Typography>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography noWrap sx={{ fontWeight: 600 }}>
                        {a.title}
                      </Typography>
                      <Typography variant="caption">
                        {date(a.start_time)} · {longest ? clock(a.total_timer_time) : formatDistance(a.total_distance)}
                      </Typography>
                    </Box>
                    <Typography variant="h6">{format(value)} →</Typography>
                  </Box>
                ))}
              </>
            );
          }}
        </QueryBoundary>
      </SectionContainer>

      {sport === "cycling" && (
        <SectionContainer maxWidth="1000px" centered variant="paper" spacing="compact">
          <PowerProfileComparison />
        </SectionContainer>
      )}
    </Box>
  );
};
export default Best;
