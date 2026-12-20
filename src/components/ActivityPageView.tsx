import Box from "@mui/material/Box";
import Grid from "@mui/material/Grid";

import ActivityBox from "./ActivityBox";
import ActivityNotifications from "./ActivityNotifications";
import LapChart from "./LapChart";
import Performances from "./Performances";
import PowerPerformances from "./PowerPerformances";
import ActivityCharts from "./ActivityCharts";
import ActivityZones from "./ActivityZones";

import { useSearchParams } from "react-router-dom";
import { bestEfforts, targetOf } from "./efforts";
import { SectionContainer } from "./ui";
import { processTracePointData } from "../utils";
import type { Activity } from "../types";
import { useActivityZones } from "../hooks";

interface ActivityPageViewProps {
  data: Activity;
}

const ActivityPageView = ({ data }: ActivityPageViewProps) => {
  const { data: zonesData } = useActivityZones(data.id.toString());

  const [params, setParams] = useSearchParams();
  const selected = Number(params.get("effort"));
  const performances = bestEfforts(data);
  const effort = performances.find((p) => targetOf(p) === selected)?.effort ?? null;
  const onSelect = (target: number) => {
    const next = new URLSearchParams(params);
    if (target) next.set("effort", String(target));
    else next.delete("effort");
    setParams(next, { replace: true, preventScrollReset: true });
  };

  return (
    <Box sx={{ width: "100%" }}>
      <ActivityBox activity={data} isDetailed />
      <Performances performances={performances} activity={data} selected={selected} onSelect={onSelect} />
      {!performances.length && !!data.notifications?.length && (
        <ActivityNotifications notifications={data.notifications} />
      )}
      {!!data.tracepoints?.length && (
        <ActivityCharts
          key={data.id}
          chartData={processTracePointData(data.tracepoints)}
          activity={data}
          effort={effort}
        />
      )}
      {!!data.laps?.length && (
        <SectionContainer maxWidth={{ xs: "100%", sm: "600px" }} centered>
          <LapChart laps={data.laps} sport={data.sport} />
        </SectionContainer>
      )}
      {data.sport === "cycling" && data.performance_power?.some((p) => p.power > 0) && (
        <PowerPerformances performances={data.performance_power} showTable={false} />
      )}
      {zonesData && (
        <Box sx={{ width: "100%", px: 2 }}>
          <Grid container spacing={2} sx={{ justifyContent: "center", maxWidth: "1200px", margin: "0 auto" }}>
            {zonesData.heartRate && zonesData.heartRate.length > 0 && (
              <Grid size={{ xs: 12, md: 4 }}>
                <SectionContainer maxWidth="100%" centered>
                  <ActivityZones zones={zonesData.heartRate} title="Heart Rate Zones" />
                </SectionContainer>
              </Grid>
            )}

            {zonesData.power && zonesData.power.length > 0 && data.sport === "cycling" && (
              <Grid size={{ xs: 12, md: 4 }}>
                <SectionContainer maxWidth="100%" centered>
                  <ActivityZones zones={zonesData.power} title="Power Zones" />
                </SectionContainer>
              </Grid>
            )}

            {zonesData.pace && zonesData.pace.length > 0 && data.sport === "running" && (
              <Grid size={{ xs: 12, md: 4 }}>
                <SectionContainer maxWidth="100%" centered>
                  <ActivityZones zones={zonesData.pace} title="Pace Zones" />
                </SectionContainer>
              </Grid>
            )}
          </Grid>
        </Box>
      )}
    </Box>
  );
};

export default ActivityPageView;
