import { Box, Paper, Typography } from "@mui/material";
import EmojiEvents from "@mui/icons-material/EmojiEvents";
import type { Notification } from "../types";
import { getNotificationMessage } from "./activityNotificationUtils";

interface ActivityNotificationsProps {
  notifications: Notification[];
}

const ActivityNotifications = ({ notifications }: ActivityNotificationsProps) => {
  if (!notifications?.length) return null;

  return (
    <Paper component="section" aria-label="Achievements" variant="outlined" sx={{ p: 2, mb: 2 }}>
      <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
        Achievements ({notifications.length})
      </Typography>
      <Box
        component="ul"
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(285px, 100%), 1fr))",
          gap: 1,
          p: 0,
          m: 0,
          listStyle: "none",
        }}
      >
        {notifications.map((notification) => {
          const allTime = notification.type === "best_effort_all_time";
          return (
            <Box
              component="li"
              key={notification.id}
              sx={{
                display: "flex",
                gap: 1,
                alignItems: "center",
                bgcolor: allTime ? "#edf8f1" : "#eff6ff",
                color: allTime ? "#14603e" : "#204e85",
                borderRadius: 1.5,
                py: 1,
                px: 1.25,
                fontSize: 14,
                fontWeight: 600,
              }}
            >
              <EmojiEvents fontSize="small" />
              {getNotificationMessage(notification) || notification.message}
            </Box>
          );
        })}
      </Box>
    </Paper>
  );
};

export default ActivityNotifications;
