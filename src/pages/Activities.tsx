import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Alert, Box, Button, Pagination, Paper, useMediaQuery } from "@mui/material";
import { useActivitiesStore, useAuthStore } from "../store";
import { fetchActivityLog } from "../api";
import { readLog, type UpdateLog } from "../activityLog";
import ActivitiesPageView, { LogSummary } from "../components/ActivitiesPageView";
import ActivitiesTable from "../components/ActivitiesTable";
import ActivityCalendar from "../components/ActivityCalendar";
import { SkeletonTable } from "../components/ui";

export default function ActivitiesPage() {
  const [params, setParams] = useSearchParams();
  const [preferred] = useState(() => useActivitiesStore.getState().view);
  const user = useAuthStore((s) => s.user?.id);
  const state = readLog(params, preferred);
  const { query, view, page, comparison } = state;
  const compact = useMediaQuery("(max-width:767px)");
  const update: UpdateLog = (changes, replace = false) => {
    const next = new URLSearchParams(params);
    next.set("view", view);
    next.delete("page");
    if (
      ("from" in changes && changes.from !== state.filters.from) ||
      ("to" in changes && changes.to !== state.filters.to)
    )
      next.delete("month");
    if ("month" in changes) next.delete("day");
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace, preventScrollReset: !("page" in changes) });
  };
  const { data, error, refetch } = useQuery({
    queryKey: ["activities", "log", user, query],
    queryFn: () => fetchActivityLog(query, view === "calendar"),
  });
  const pages = data ? Math.ceil(data.pagination.total / data.pagination.per_page) : 0;
  return (
    <>
      <ActivitiesPageView state={state} update={update} />
      {error ? (
        <Alert severity="error" action={<Button onClick={() => refetch()}>Retry</Button>}>
          Failed to load activities.
        </Alert>
      ) : !data ? (
        <Box role="status" aria-label="Loading activities">
          <SkeletonTable rows={5} />
        </Box>
      ) : (
        <>
          {data.totals && <LogSummary current={data.totals} previous={data.previous ?? null} comparison={comparison} />}
          {view === "calendar" ? (
            <ActivityCalendar state={state} update={update} rows={data.activities} />
          ) : (
            <>
              {data.activities.length ? (
                <ActivitiesTable rows={data.activities} state={state} update={update} />
              ) : (
                <Paper variant="outlined" sx={{ p: 4, textAlign: "center" }}>
                  No activities found.
                  {page > 1 && <Button onClick={() => update({ page: "1" })}>First page</Button>}
                </Paper>
              )}
              {pages > 1 && (
                <Pagination
                  count={pages}
                  size={compact ? "small" : "medium"}
                  siblingCount={compact ? 0 : 1}
                  shape="rounded"
                  page={page}
                  onChange={(_, value) => update({ page: String(value) })}
                  sx={{ mt: 2, display: "flex", justifyContent: "center" }}
                />
              )}
            </>
          )}
        </>
      )}
    </>
  );
}
