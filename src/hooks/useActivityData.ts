import type { AxiosError } from "axios";
import { type QueryClient, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchActivity, updateActivity } from "../api";
import type { Activity, ActivityUpdate } from "../types";

export const useActivityData = (activityId: string) => {
  return useQuery({
    queryKey: ["activityId", activityId],
    queryFn: async () => fetchActivity(activityId),
  });
};

export function invalidateActivityQueries(client: QueryClient) {
  const keys = [
    "activities",
    "weeks",
    "profile",
    "fitness",
    "homeActivities",
    "heatmap",
    "best",
    "powerProfile",
    "activityId",
  ];
  for (const key of keys) {
    client.invalidateQueries({ queryKey: [key] });
  }
}

export function useUpdateActivity(id: string) {
  const client = useQueryClient();
  return useMutation<Activity, AxiosError<{ detail: unknown }>, ActivityUpdate>({
    mutationFn: (updates: ActivityUpdate) => updateActivity(id, updates),
    onSuccess: (_, updates) => {
      client.setQueryData<Activity>(["activityId", id], (current) => current && { ...current, ...updates });
      invalidateActivityQueries(client);
    },
  });
}
