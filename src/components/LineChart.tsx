import { useRef, useEffect, memo } from "react";
import { type ChartOptions, Chart, type Plugin, Decimation } from "chart.js";
import { Line } from "react-chartjs-2";
import zoomPlugin from "chartjs-plugin-zoom";
import { useTheme } from "@mui/material/styles";
import useMediaQuery from "@mui/material/useMediaQuery";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import IconButton from "@mui/material/IconButton";
import ZoomOutMapIcon from "@mui/icons-material/ZoomOutMap";
import { clock } from "../utils";

Chart.register(zoomPlugin, Decimation);

interface LineChartProps {
  labels: number[];
  data: number[];
  title?: string;
  xAxisLabel?: string;
  xUnit?: string;
  yAxisLabel?: string;
  unit?: string;
  interval?: number[] | null;
  cursor?: number | null;
  onCursor?: (index: number | null) => void;
  zoom?: number[] | null;
  onZoom?: (range: number[] | null) => void;
  pace?: boolean;
}

const LineChart = ({
  labels,
  data,
  title,
  xAxisLabel,
  xUnit = "km",
  yAxisLabel,
  unit,
  interval,
  cursor,
  onCursor,
  zoom,
  onZoom,
  pace,
}: LineChartProps) => {
  const overlay = useRef({ interval, cursor });
  useEffect(() => {
    overlay.current = { interval, cursor };
    chartRef.current?.draw();
  }, [interval, cursor]);
  const guides: Plugin<"line"> = {
    id: "activityGuides",
    afterDatasetsDraw({ ctx, scales: { x }, chartArea: { top, bottom, left, right } }) {
      const { interval, cursor } = overlay.current;
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, right - left, bottom - top);
      ctx.clip();
      if (interval) {
        const a = x.getPixelForValue(interval[0]),
          b = x.getPixelForValue(interval[1]);
        ctx.fillStyle = "rgba(255,107,53,.22)";
        ctx.fillRect(a, top, Math.max(3, b - a), bottom - top);
        ctx.fillStyle = "#d94b10";
        for (const pos of [a, b]) ctx.fillRect(pos - 1, top, 2, bottom - top);
      }
      if (cursor != null) {
        ctx.fillStyle = "#192b3a";
        ctx.fillRect(x.getPixelForValue(cursor) - 1, top, 2, bottom - top);
      }
      ctx.restore();
    },
  };
  const syncZoom = ({ chart }: { chart: Chart }) => onZoom?.([chart.scales.x.min, chart.scales.x.max]);
  const chartRef = useRef<Chart<"line">>(null);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const isSmall = useMediaQuery(theme.breakpoints.down("sm"));

  const filteredData = data.filter(Number.isFinite);
  const dataMin = filteredData.length > 0 ? Math.min(...filteredData) : 0;
  const dataMax = filteredData.length > 0 ? Math.max(...filteredData) : 100;
  const dataRange = dataMax - dataMin;
  const yPadding = dataRange > 0 ? dataRange * 0.1 : 10;

  const handleResetZoom = () => {
    chartRef.current?.resetZoom();
    onZoom?.(null);
  };

  const inspect = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const chart = chartRef.current;
    if (!chart || !onCursor) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = chart.scales.x.getValueForPixel(((event.clientX - rect.left) * chart.width) / rect.width);
    if (x == null || !labels.length) return;
    const nearest = labels.reduce((best, value, i) => (Math.abs(value - x) < Math.abs(labels[best] - x) ? i : best), 0);
    onCursor(nearest);
  };

  const lineOptions: ChartOptions<"line"> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,

    interaction: {
      intersect: false,
      mode: "index",
    },
    scales: {
      x: {
        type: "linear",
        min: zoom?.[0] ?? 0,
        max: zoom?.[1] ?? Math.max(...labels, interval?.[1] ?? 0, 0.01),
        grid: {
          display: !isSmall,
          color: "rgba(0, 0, 0, 0.06)",
          lineWidth: 1,
        },
        border: {
          dash: [2, 2],
        },
        ticks: {
          font: {
            size: isSmall ? 10 : 12,
          },
        },
        title: {
          display: !!xAxisLabel,
          text: xAxisLabel || "",
          font: {
            size: isSmall ? 11 : 13,
          },
        },
      },
      y: {
        reverse: !!pace,
        afterFit: (axis) => {
          axis.width = isSmall ? 58 : 76;
        },
        min: pace ? Math.max(0, dataMin - yPadding) : dataMin - yPadding,
        max: dataMax + yPadding,
        grid: {
          display: !isSmall,
          color: "rgba(0, 0, 0, 0.06)",
          lineWidth: 1,
        },
        border: {
          dash: [2, 2],
        },
        ticks: {
          ...(pace && { callback: (value: string | number) => clock(Number(value)) }),
          font: {
            size: isSmall ? 10 : 12,
          },
        },
        title: {
          display: !!yAxisLabel,
          text: yAxisLabel || "",
          font: {
            size: isSmall ? 11 : 13,
          },
        },
      },
    },
    elements: {
      point: {
        radius: isSmall ? 1 : 0,
        hoverRadius: isMobile ? 6 : 4,
        hitRadius: isMobile ? 12 : 8,
      },
      line: {
        tension: 0.1,
        borderJoinStyle: "round",
        borderCapStyle: "round",
      },
    },
    plugins: {
      decimation: {
        enabled: true,
        algorithm: "lttb",
        samples: 500,
      },
      legend: {
        display: false,
      },
      tooltip: {
        enabled: true,
        titleFont: {
          size: isSmall ? 12 : 14,
        },
        bodyFont: {
          size: isSmall ? 11 : 13,
        },
        padding: isMobile ? 12 : 8,
        callbacks: {
          label: (context) => {
            const value = context.parsed.y;
            if (value === null) return "";
            const formattedValue = pace ? clock(value) : Number.isInteger(value) ? value.toString() : value.toFixed(1);
            return unit ? `${formattedValue} ${unit}` : formattedValue;
          },
          title: (items) => {
            if (items.length > 0) {
              const x = items[0].parsed.x;
              if (x === null) return "";
              return `${x.toFixed(2)} ${xUnit}`;
            }
            return "";
          },
        },
      },
      zoom: {
        pan: {
          onPanComplete: syncZoom,
          enabled: !isSmall,
          mode: "x",
        },
        zoom: {
          onZoomComplete: syncZoom,
          wheel: {
            enabled: !isSmall,
          },
          pinch: {
            enabled: true,
          },
          mode: "x",
        },
      },
    },
  };

  const lineData = {
    labels: labels,
    datasets: [
      {
        data: data,
        borderWidth: isMobile ? 3 : 2,
        borderColor: "#2869ac",
        fill: true,
        backgroundColor: "rgba(40,105,172,0.07)",
      },
    ],
  };

  const chartHeight = isSmall ? 140 : isMobile ? 160 : 180;

  return (
    <Box sx={{ width: "100%" }}>
      {title && (
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1 }}>
          <Typography
            variant="subtitle2"
            sx={{
              fontSize: isSmall ? 14 : 16,
              fontWeight: 500,
              color: "text.primary",
            }}
          >
            {title}
          </Typography>
          {(!isSmall || zoom) && (
            <IconButton
              size="small"
              onClick={handleResetZoom}
              sx={{
                opacity: 0.6,
                "&:hover": { opacity: 1 },
                p: 0.5,
              }}
              title="Reset zoom"
            >
              <ZoomOutMapIcon sx={{ fontSize: 18 }} />
            </IconButton>
          )}
        </Box>
      )}
      <Box
        sx={{
          width: "100%",
          height: `${chartHeight}px`,
          touchAction: "pan-y",
        }}
      >
        <Line
          onPointerDown={inspect}
          onPointerMove={inspect}
          onPointerLeave={(event) => {
            if (event.pointerType === "mouse") onCursor?.(null);
          }}
          role="img"
          aria-label="Activity data chart"
          ref={chartRef}
          options={lineOptions}
          data={lineData}
          plugins={[guides]}
        />
      </Box>
    </Box>
  );
};

export default memo(LineChart);
