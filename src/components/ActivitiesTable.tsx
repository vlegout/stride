import { MenuItem, Select, useMediaQuery, Button } from "@mui/material";
import { ActivityRow } from "./ActivityBox";
import { Link } from "react-router-dom";
import MuiLink from "@mui/material/Link";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Pagination from "@mui/material/Pagination";

import { fetchActivities, createActivitiesQueryKey } from "../api";
import { formatDateTime, formatDistance, formatSpeed } from "../utils";
import type { Activity, ActivitiesQueryParams, Sport } from "../types";
import ActivityLogo from "./ActivityLogo";
import { useActivitiesStore } from "../store";
import { DataTable, SkeletonTable, type Column } from "./ui";

const ActivitiesTable = () => {
  const { sport, distance, race, page, order, orderBy, setPage, setOrder, setOrderBy } = useActivitiesStore();

  const compact = useMediaQuery("(max-width:767px)");
  const queryParams: ActivitiesQueryParams = {
    sport,
    distance,
    fetchMap: false,
    limit: 10,
    race,
    page,
    order,
    orderBy,
  };

  const { data, error, isPending } = useQuery({
    queryKey: createActivitiesQueryKey(queryParams),
    queryFn: fetchActivities,
    placeholderData: keepPreviousData,
  });

  const sortHandler = (columnId: string): void => {
    const newOrder = order === "asc" ? "desc" : "asc";
    setOrderBy(columnId as keyof Activity);
    setOrder(newOrder);
  };

  const columns: Column<Activity>[] = [
    {
      id: "sport",
      label: "Sport",
      render: (value) => <ActivityLogo sport={value as Sport} width={25} />,
    },
    {
      id: "title",
      label: "Title",
      render: (value, row) => (
        <MuiLink component={Link} to={`/activities/${row.id}`}>
          {value as string}
        </MuiLink>
      ),
    },
    {
      id: "location",
      label: "Location",
      render: (_, row) => [row.city, row.country].filter(Boolean).join(", ") || "—",
    },
    {
      id: "start_time",
      label: "Start Time",
      format: (value) => formatDateTime(value as number),
    },
    {
      id: "total_distance",
      label: "Distance",
      sortable: true,
      format: (value) => formatDistance(value as number),
    },
    {
      id: "avg_speed",
      label: "Average Speed",
      sortable: true,
      render: (value, row) => formatSpeed(value as number, row.sport as Sport, "—"),
    },
    {
      id: "avg_power",
      label: "Avg Power",
      sortable: true,
      format: (value) => (value ? Math.round(value as number).toString() : "—"),
    },
    {
      id: "total_ascent",
      label: "Total Ascent",
      sortable: true,
      format: (value) => (value ? `${value}` : "—"),
    },
    {
      id: "total_calories",
      label: "Calories",
      sortable: true,
      format: (value) => (value ? Math.round(value as number).toString() : "—"),
    },
    {
      id: "total_training_effect",
      label: "Training Effect",
      format: (value) => (value ? (value as number).toFixed(1) : "—"),
    },
    {
      id: "training_stress_score",
      label: "TSS",
      sortable: true,
      format: (value) => (value ? Math.round(value as number).toString() : "—"),
    },
    {
      id: "race",
      label: "Race",
      render: (value) => (value ? "Yes" : "No"),
    },
    {
      id: "notification_count",
      label: "Notifications",
      format: (value) => (value ? `${value}` : "—"),
    },
    { id: "device", label: "Device" },
  ];

  if (error)
    return (
      <Alert severity="error" sx={{ m: 3 }}>
        Failed to load activities. Please try again.
      </Alert>
    );
  if (isPending || !data) {
    return (
      <div role="status" aria-busy="true" aria-label="Loading activities...">
        <SkeletonTable rows={10} />
      </div>
    );
  }

  return (
    <>
      {compact ? (
        <Box>
          <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1, mb: 1 }}>
            <Select
              size="small"
              inputProps={{ "aria-label": "Sort by" }}
              value={orderBy || "start_time"}
              onChange={(e) => {
                setOrderBy(e.target.value);
                setPage(1);
              }}
            >
              {columns
                .filter((c) => c.sortable || c.id === "start_time")
                .map((c) => (
                  <MenuItem key={c.id} value={c.id}>
                    {c.label}
                  </MenuItem>
                ))}
            </Select>
            <Button
              onClick={() => {
                setOrder(order === "asc" ? "desc" : "asc");
                setPage(1);
              }}
            >
              {order === "asc" ? "Ascending ↑" : "Descending ↓"}
            </Button>
          </Box>
          {data.activities.length
            ? data.activities.map((a) => <ActivityRow key={a.id} activity={a} />)
            : "No activities found"}
        </Box>
      ) : (
        <DataTable
          columns={columns}
          rows={data.activities}
          sortColumn={orderBy}
          sortDirection={order}
          onSort={sortHandler}
          responsive
        />
      )}
      <Box sx={{ margin: "auto", marginTop: "20px", display: "flex", justifyContent: "center" }}>
        <Pagination
          count={Math.ceil(data.pagination.total / data.pagination.per_page)}
          shape="rounded"
          size={compact ? "small" : "medium"}
          siblingCount={compact ? 0 : 1}
          page={page}
          onChange={(_event, value) => {
            setPage(value);
          }}
        />
      </Box>
    </>
  );
};

export default ActivitiesTable;
