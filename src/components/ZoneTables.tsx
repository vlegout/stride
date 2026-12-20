import { Box, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import type { Zone } from "../types";
import { colors } from "../colors";

const columns = [
  { type: "heart_rate", label: "Heart rate", unit: "bpm" },
  { type: "pace", label: "Pace", unit: "min/km" },
  { type: "power", label: "Power", unit: "W" },
] as const;

function threshold(zone: Zone | undefined) {
  if (!zone) return "—";
  const value = Math.round(zone.max_value);
  if (zone.type === "pace") return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
  return value;
}

export default function ZoneTables({ zones }: { zones: Zone[] }) {
  const available = columns.filter((col) => zones.some((z) => z.type === col.type));
  const indices = [...new Set(zones.map((z) => z.index))].sort((a, b) => a - b);
  return (
    <>
      <Typography variant="h5" component="h2">
        Training zones
      </Typography>
      {!indices.length ? (
        <Typography variant="body2" sx={{ mt: 1 }}>
          No training zones available.
        </Typography>
      ) : (
        <>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
            Current upper limits for each zone.
          </Typography>
          <Table
            aria-label="Training zone limits"
            size="small"
            sx={{
              mt: 1,
              "& th, & td": { px: 0.5, py: 1.25, borderColor: "#edf0f4", fontSize: 14 },
              "& thead th": {
                color: "#475569",
                fontSize: 13,
                lineHeight: 1.4,
                verticalAlign: "top",
                whiteSpace: "normal",
              },
            }}
          >
            <TableHead>
              <TableRow>
                <TableCell scope="col">Zone</TableCell>
                {available.map((col) => (
                  <TableCell key={col.type} align="right" scope="col">
                    {col.label}
                    <Typography component="div" variant="caption" color="text.secondary">
                      {col.unit}
                    </Typography>
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {indices.map((index) => (
                <TableRow key={index}>
                  <TableCell component="th" scope="row">
                    <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, fontWeight: 600 }}>
                      <Box
                        component="span"
                        sx={{
                          width: 10,
                          height: 10,
                          borderRadius: "50%",
                          bgcolor: colors.chart.zones[index - 1] ?? colors.grey[500],
                        }}
                      />
                      Z{index}
                    </Box>
                  </TableCell>
                  {available.map((col) => (
                    <TableCell key={col.type} align="right">
                      {threshold(zones.find((z) => z.index === index && z.type === col.type))}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
    </>
  );
}
