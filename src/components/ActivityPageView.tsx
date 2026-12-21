import { Box, Paper, Typography } from "@mui/material";
import { useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import ActivityBox from "./ActivityBox";
import ActivityNotifications from "./ActivityNotifications";
import LapChart from "./LapChart";
import Performances from "./Performances";
import PowerPerformances from "./PowerPerformances";
import ActivityCharts from "./ActivityCharts";
import ActivityZones from "./ActivityZones";
import { bestEfforts, effortSummary, targetOf } from "./efforts";
import type { Selection, ZoneMetric } from "./activityAnalysis";
import { processTracePointData } from "../utils";
import type { Activity, ZoneSummary } from "../types";
import { useActivityZones } from "../hooks";

interface ActivityPageViewProps {
  data: Activity;
}

function ActivityDetails({ data }: ActivityPageViewProps) {
  const { data: zonesData } = useActivityZones(data.id);
  const [params, setParams] = useSearchParams();
  const [selection, setSelection] = useState<Selection | null>(null);
  const analysis = useRef<HTMLDivElement>(null);
  const selected = Number(params.get("effort"));
  const performances = bestEfforts(data);
  const best = performances.find((p) => targetOf(p) === selected);
  const highlight = useMemo(
    () => (best?.effort ? { label: effortSummary(best).label, intervals: [best.effort] } : selection),
    [best, selection],
  );
  const chartData = useMemo(
    () => (data.tracepoints?.length ? processTracePointData(data.tracepoints) : null),
    [data.tracepoints],
  );
  const select = (value: Selection | null, target = 0) => {
    setSelection(value);
    if (target || params.has("effort")) {
      const next = new URLSearchParams(params);
      if (target) next.set("effort", String(target));
      else next.delete("effort");
      setParams(next, { replace: true, preventScrollReset: true });
    }
    if (value || (target && performances.find((p) => targetOf(p) === target)?.effort)) {
      analysis.current?.scrollIntoView?.({ block: "start" });
    }
  };
  const zones: [ZoneMetric, ZoneSummary[]][] = [];
  if (zonesData?.heartRate?.length) zones.push(["Heart rate", zonesData.heartRate]);
  if (data.sport === "cycling" && zonesData?.power?.length) zones.push(["Power", zonesData.power]);
  if (data.sport === "running" && zonesData?.pace?.length) zones.push(["Pace", zonesData.pace]);
  const controls = { ...(selection && { selected: selection.label }), ...(chartData && { onSelect: select }) };
  return (
    <Box sx={{ width: "100%" }}>
      <ActivityBox activity={data} isDetailed />
      <ActivityNotifications notifications={data.notifications ?? []} />
      {chartData && (
        <Box ref={analysis} sx={{ scrollMarginTop: 12 }}>
          <ActivityCharts chartData={chartData} activity={data} selection={highlight} onClear={() => select(null)} />
        </Box>
      )}
      {(!!data.laps?.length || !!chartData) && (
        <LapChart laps={data.laps ?? []} sport={data.sport} activity={data} {...controls} />
      )}
      {!!zones.length && (
        <Box component="section" aria-label="Training zones" sx={{ mb: 2 }}>
          <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
            Training zones
          </Typography>
          <Box
            sx={{
              display: "grid",
              gap: 2,
              gridTemplateColumns: { xs: "minmax(0,1fr)", md: `repeat(${zones.length},minmax(0,1fr))` },
            }}
          >
            {zones.map(([title, rows]) => (
              <ActivityZones key={title} zones={rows} title={title} trace={data.tracepoints ?? []} {...controls} />
            ))}
          </Box>
        </Box>
      )}
      {data.sport === "cycling" && data.performance_power?.some((p) => p.power > 0) && (
        <Paper variant="outlined" sx={{ p: 2, mb: 2, "& > div": { mb: 0 } }}>
          <PowerPerformances performances={data.performance_power} showTable={false} />
        </Paper>
      )}
      <Performances
        performances={performances}
        activity={data}
        selected={selected}
        onSelect={(target) => select(null, target)}
      />
    </Box>
  );
}

export default function ActivityPageView({ data }: ActivityPageViewProps) {
  return <ActivityDetails key={data.id} data={data} />;
}
