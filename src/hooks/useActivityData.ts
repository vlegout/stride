import { type QueryClient, useQuery } from "@tanstack/react-query";
import { fetchActivity } from "../api";

export const useActivityData = (activityId: string) => {
  return useQuery({
    queryKey: ["activityId", activityId],
    queryFn: async () => fetchActivity(activityId),
  });
};

export function invalidateActivityQueries(client: QueryClient) {
  const keys = ["activities", "weeks", "profile", "fitness", "homeActivities", "best", "powerProfile", "activityId"];
  for (const key of keys) {
    client.invalidateQueries({ queryKey: [key] });
  }
}
