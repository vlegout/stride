import { divIcon } from "leaflet";
import { MapContainer, CircleMarker, Polyline, TileLayer, Marker } from "react-leaflet";
import type { MapComponentProps } from "./MapTypes";

const startIcon = divIcon({
  html: '<div style="background-color: #22c55e; color: white; border-radius: 50%; width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; font-weight: bold; font-size: 12px; border: 2px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.3);">S</div>',
  className: "custom-marker",
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

const endIcon = divIcon({
  html: '<div style="background-color: #ef4444; color: white; border-radius: 50%; width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; font-weight: bold; font-size: 12px; border: 2px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.3);">E</div>',
  className: "custom-marker",
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

const MapComponent = ({
  bounds,
  points,
  highlight = [],
  cursor,
  height = "400px",
  width = "100%",
  showMarkers = true,
}: MapComponentProps) => {
  return (
    <MapContainer
      bounds={bounds}
      boundsOptions={{ padding: [20, 20] }}
      scrollWheelZoom={false}
      style={{ height, width, zIndex: 0 }}
    >
      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Polyline positions={points} pathOptions={{ color: highlight.length ? "#79869a" : "#2869ac", weight: 3 }} />
      {highlight.length >= 2 && (
        <Polyline positions={highlight} pathOptions={{ color: "#f45715", weight: 6, opacity: 1 }} />
      )}
      {cursor && (
        <CircleMarker
          center={cursor}
          radius={6}
          pathOptions={{ color: "white", weight: 2, fillColor: "#16253c", fillOpacity: 1 }}
        />
      )}
      {showMarkers && (
        <>
          <Marker position={points[0]} icon={startIcon} />
          <Marker position={points[points.length - 1]} icon={endIcon} />
        </>
      )}
    </MapContainer>
  );
};

export default MapComponent;
