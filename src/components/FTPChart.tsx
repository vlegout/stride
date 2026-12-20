import { Box, Typography } from "@mui/material";
import { Line } from "react-chartjs-2";
import { Chart as ChartJS, LinearScale, PointElement, LineElement, Tooltip, Legend, Filler } from "chart.js";
import { DateTime } from "luxon";
import type { FtpData } from "../types";
import { colors } from "../colors";
import { axis, chartHeight, fullDate, row, summary } from "./fitness";

ChartJS.register(LinearScale, PointElement, LineElement, Tooltip, Legend, Filler);

export default function FTPChart({ ftp }: { ftp: FtpData[] }) {
  if (!ftp.length) return null;
  const { current, delta, peak, average } = summary(ftp.map((record) => record.ftp));
  const points = ftp.map((f) => ({ x: DateTime.fromISO(f.date).toMillis(), y: f.ftp }));
  const long = points[points.length - 1].x - points[0].x > 180 * 86400000;
  return (
    <>
      <Box sx={row}>
        <Typography variant="h5" component="h2">
          Cycling FTP
        </Typography>
        <Typography variant="body2">
          Peak {peak} W · Avg {average} W
        </Typography>
      </Box>
      <Box sx={{ ...row, justifyContent: "flex-start", mt: 1 }}>
        <Typography variant="h3" component="span">
          {current} W
        </Typography>
        <Typography variant="body2">
          Estimated functional threshold power on {fullDate(ftp[ftp.length - 1].date)}
        </Typography>
        {ftp.length > 1 && (
          <Typography variant="body2" sx={{ fontWeight: 600, color: delta > 0 ? "#146b56" : "text.secondary" }}>
            {delta > 0 ? "+" : ""}
            {delta} W since {fullDate(ftp[0].date)}
          </Typography>
        )}
      </Box>
      {ftp.length > 1 && (
        <Box sx={chartHeight}>
          <Line
            role="img"
            aria-label="FTP evolution over time"
            data={{
              datasets: [
                {
                  label: "FTP",
                  data: points,
                  borderColor: colors.chart.power,
                  backgroundColor: colors.chart.powerLight,
                  borderWidth: 2,
                  pointRadius: points.length > 60 ? 0 : 3,
                  pointBackgroundColor: colors.chart.power,
                  fill: true,
                },
              ],
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              animation: false,
              interaction: { mode: "nearest", axis: "x", intersect: false },
              plugins: {
                legend: { display: false },
                tooltip: {
                  callbacks: {
                    title: (items) => fullDate(ftp[items[0].dataIndex].date),
                    label: (item) => `${item.parsed.y} W`,
                  },
                },
              },
              scales: {
                x: {
                  type: "linear",
                  ...axis,
                  min: points[0].x,
                  max: points[points.length - 1].x,
                  ticks: {
                    ...axis.ticks,
                    callback: (value) => DateTime.fromMillis(+value).toFormat(long ? "MMM yy" : "d MMM"),
                  },
                },
                y: { ticks: { precision: 0, maxTicksLimit: 5, callback: (v) => `${v} W` }, grid: { color: "#edf0f4" } },
              },
            }}
          />
        </Box>
      )}
    </>
  );
}
