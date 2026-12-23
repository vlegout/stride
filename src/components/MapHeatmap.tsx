import { useEffect, useMemo, useRef, useState } from "react";
import { Box, Dialog, IconButton, Paper, Slider, Tooltip } from "@mui/material";
import Fullscreen from "@mui/icons-material/Fullscreen";
import FullscreenExit from "@mui/icons-material/FullscreenExit";
import MyLocation from "@mui/icons-material/MyLocation";
import FilterCenterFocus from "@mui/icons-material/FilterCenterFocus";
import { latLngBounds, type Map as LeafletMap } from "leaflet";
import { MapContainer, Polyline, TileLayer, useMap, useMapEvents } from "react-leaflet";
import type { HeatmapPolyline } from "../types";
import { localRoutes, sportColors } from "../heatmap";

function routeBounds(lines: HeatmapPolyline[]) {
  const bounds = latLngBounds([]);
  for (const line of lines) for (const point of line.coordinates) bounds.extend(point);
  return bounds;
}

const fit = { padding: [28, 28] as [number, number], maxZoom: 16, animate: false };

function Routes({ lines, opacity }: { lines: HeatmapPolyline[]; opacity: number }) {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const paths = useMemo(
    () =>
      Object.entries(sportColors).map(([sport, color]) => ({
        sport,
        color,
        positions: lines.filter((line) => line.sport === sport).map((line) => line.coordinates),
      })),
    [lines],
  );
  const weight = Math.max(1.2, Math.min(4, (zoom - 6) * 0.38));
  return paths.map(
    ({ sport, color, positions }) =>
      positions.length > 0 && (
        <Polyline key={sport} positions={positions} interactive={false} pathOptions={{ color, opacity, weight }} />
      ),
  );
}

const floating = {
  position: "absolute",
  zIndex: 1000,
  display: "flex",
  alignItems: "center",
  borderRadius: 2,
  boxShadow: "0 1px 5px #14273930",
  color: "#25384a",
};

export default function MapHeatmap({ polylines }: { polylines: HeatmapPolyline[] }) {
  const [expanded, setExpanded] = useState(false);
  const [opacity, setOpacity] = useState(75);
  const [map, setMap] = useState<LeafletMap | null>(null);
  const bounds = useMemo(() => {
    const nearby = localRoutes(polylines);
    const all = routeBounds(polylines);
    return { all, home: nearby === polylines ? all : routeBounds(nearby) };
  }, [polylines]);
  const view = useRef<{ center: [number, number]; zoom: number } | null>(null);
  function toggle() {
    if (map) {
      const center = map.getCenter();
      view.current = { center: [center.lat, center.lng], zoom: map.getZoom() };
    }
    setExpanded(!expanded);
  }
  useEffect(() => {
    if (!map) return;
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    if (view.current) {
      map.setView(view.current.center, view.current.zoom, { animate: false });
      view.current = null;
    } else map.fitBounds(bounds.home, fit);
    return () => observer.disconnect();
  }, [bounds, map]);
  const fullscreen = expanded ? "Exit fullscreen" : "Fullscreen";
  const content = (
    <Box
      role="region"
      aria-label="Route map"
      sx={{
        position: "relative",
        isolation: "isolate",
        height: expanded ? "100%" : { xs: "clamp(330px,calc(100dvh - 394px),640px)", md: "clamp(450px,66dvh,850px)" },
        "& .leaflet-tile-pane": { filter: "saturate(.28) brightness(1.04)" },
        "& .leaflet-container": { background: "#edf1f3", height: "100%", width: "100%" },
        "& .leaflet-control-zoom": {
          border: 0,
          borderRadius: 2,
          overflow: "hidden",
          boxShadow: floating.boxShadow,
          m: 1.5,
        },
        "& .leaflet-control-zoom a": { width: 38, height: 38, lineHeight: "38px", color: floating.color },
        "& .leaflet-control-attribution": { fontSize: 10 },
      }}
    >
      <MapContainer ref={setMap} bounds={bounds.home} boundsOptions={fit} preferCanvas>
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        />
        <Routes lines={polylines} opacity={opacity / 100} />
      </MapContainer>
      <Paper
        sx={{
          ...floating,
          top: 12,
          right: 12,
          flexDirection: "column",
          "& button": { color: "inherit", width: 40, height: 40 },
        }}
      >
        <Tooltip title={fullscreen} placement="left">
          <IconButton aria-label={fullscreen} onClick={toggle}>
            {expanded ? <FullscreenExit /> : <Fullscreen />}
          </IconButton>
        </Tooltip>
        <Tooltip title="Recenter on training area" placement="left">
          <IconButton aria-label="Recenter on training area" onClick={() => map?.fitBounds(bounds.home, fit)}>
            <MyLocation fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title="Fit all routes" placement="left">
          <IconButton aria-label="Fit all routes" onClick={() => map?.fitBounds(bounds.all, fit)}>
            <FilterCenterFocus />
          </IconButton>
        </Tooltip>
      </Paper>
      <Paper sx={{ ...floating, bottom: 24, left: 12, px: 1.75, py: 0.75, gap: 2, fontSize: 12, fontWeight: 600 }}>
        Opacity
        <Slider
          size="small"
          aria-label="Route opacity"
          min={10}
          max={100}
          step={5}
          value={opacity}
          onChange={(_, v) => {
            if (typeof v === "number") setOpacity(v);
          }}
          sx={{ width: { xs: 80, sm: 116 }, color: "#df541f" }}
        />
        <span style={{ minWidth: 32, textAlign: "right" }}>{opacity}%</span>
      </Paper>
    </Box>
  );
  return expanded ? (
    <Dialog fullScreen open aria-label="Fullscreen route map" onClose={toggle}>
      {content}
    </Dialog>
  ) : (
    content
  );
}
