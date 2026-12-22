import axios from "axios";
import { type } from "arktype";

import type {
  Activity,
  ActivitiesResponse,
  ActivitiesQueryParams,
  ActivityUpdate,
  ZoneSummary,
  ActivityZoneRaw,
  ApiToken,
  ApiTokenCreated,
  BestPerformanceResponse,
  FitnessScoresResponse,
  FitnessZonesResponse,
  FitnessFtpResponse,
  HeatmapResponse,
  PowerProfileResponse,
  Profile,
  Sport,
  TrainingDay,
  User,
  UserCreate,
  UserUpdate,
  GoogleAuthResponse,
  WeeksResponse,
} from "./types";
import {
  Activity as ActivityValidator,
  ActivitiesResponse as ActivitiesResponseValidator,
  ActivityZonesRawResponse as ActivityZonesRawResponseValidator,
  ApiToken as ApiTokenValidator,
  ApiTokenCreated as ApiTokenCreatedValidator,
  BestPerformanceResponse as BestPerformanceResponseValidator,
  FitnessScoresResponse as FitnessScoresResponseValidator,
  FitnessZonesResponse as FitnessZonesResponseValidator,
  FitnessFtpResponse as FitnessFtpResponseValidator,
  HeatmapResponse as HeatmapResponseValidator,
  PowerProfileResponse as PowerProfileResponseValidator,
  Profile as ProfileValidator,
  TrainingDays,
  User as UserValidator,
  GoogleAuthResponse as GoogleAuthResponseValidator,
  WeeksResponse as WeeksResponseValidator,
} from "./types";
import { useAuthStore } from "./store";
import { isTokenValid } from "./utils";

const API_URL = import.meta.env.VITE_API_URL || "";

function getAuthToken(): string | null {
  const authStore = useAuthStore.getState();

  // Check if we have a valid JWT token
  if (isTokenValid(authStore.token, authStore.tokenExpiry)) {
    return authStore.token;
  }

  // No valid token available
  return null;
}

function validateResponse<T>(data: unknown, validator: (data: unknown) => T | type.errors, context: string): T {
  const result = validator(data);
  if (result instanceof type.errors) {
    console.error(`API response validation failed for ${context}:`, result.summary);
    throw new Error(`Invalid API response: ${result.summary}`);
  }
  return result;
}

export async function apiCall<T = unknown>(url: string): Promise<T> {
  url = `${API_URL}${url}`;
  const token = getAuthToken();

  if (!token) {
    throw new Error("No valid authentication token available");
  }

  const response = await axios.get(url, {
    headers: { Authorization: `Bearer ${token}` },
  });

  return response.data;
}

export function createActivitiesQueryKey(params: ActivitiesQueryParams): [string, ActivitiesQueryParams] {
  return ["activities", params];
}

export async function fetchActivities({
  queryKey,
}: {
  queryKey: [string, ActivitiesQueryParams];
}): Promise<ActivitiesResponse> {
  const [, params] = queryKey;
  const { sport, distance, fetchMap, limit, race, page, order, orderBy } = params;

  const urlParams = [];
  if (fetchMap) urlParams.push("map=true");
  if (race) urlParams.push("race=true");
  if (sport) urlParams.push(`sport=${sport}`);
  if (page) urlParams.push(`page=${page}`);
  if (limit) urlParams.push(`limit=${limit}`);
  if (distance && distance.length === 2) {
    const [min, max] = distance;
    if (min !== undefined && min !== 0) urlParams.push(`min_distance=${min}`);
    if (max !== undefined && max !== 100) urlParams.push(`max_distance=${max}`);
  }
  if (order) urlParams.push(`order=${order}`);
  if (orderBy) urlParams.push(`order_by=${orderBy}`);
  const queryString = urlParams.length ? `?${urlParams.join("&")}` : "";

  const data = await apiCall(`/activities/${queryString}`);
  return validateResponse(data, ActivitiesResponseValidator, "fetchActivities");
}

export async function fetchActivityLog(query: string, calendar: boolean): Promise<ActivitiesResponse> {
  const params = new URLSearchParams(query);
  const fetchPage = async () =>
    validateResponse(await apiCall(`/activities/?${params}`), ActivitiesResponseValidator, "fetchActivityLog");
  const result = await fetchPage();
  if (calendar) {
    const { total, per_page } = result.pagination;
    params.delete("summary");
    for (let page = 2; per_page > 0 && (page - 1) * per_page < total; page++) {
      params.set("page", String(page));
      result.activities.push(...(await fetchPage()).activities);
    }
  }
  return result;
}

export async function fetchLastActivities(): Promise<Activity[]> {
  const data = await apiCall("/activities/");
  const ActivityArray = ActivityValidator.array();
  return validateResponse(data, ActivityArray, "fetchLastActivities");
}

export async function fetchActivity(id: string): Promise<Activity> {
  const data = await apiCall(`/activities/${id}/`);
  return validateResponse(data, ActivityValidator, "fetchActivity");
}

export async function fetchActivityZones(id: string) {
  const data = await apiCall(`/activities/${id}/zones/`);
  const response = validateResponse(data, ActivityZonesRawResponseValidator, "fetchActivityZones");
  const result: Partial<Record<"heartRate" | "power" | "pace", ZoneSummary[]>> = {};
  function summarize(rows: ActivityZoneRaw[]) {
    const total = rows.reduce((sum, r) => sum + r.time_in_zone, 0);
    const limits = new Map(
      response.configured?.filter((z) => z.type === rows[0].zone.type).map((z) => [z.index, z.max_value]),
    );
    const times = new Map<number, number>();
    for (const { zone, time_in_zone } of rows) {
      limits.set(zone.index, zone.max_value);
      times.set(zone.index, time_in_zone);
    }
    return Array.from(limits, ([zone, max]) => {
      const time = times.get(zone) ?? 0;
      return { zone, max, time, percentage: total > 0 ? (time / total) * 100 : 0 };
    }).sort((a, b) => a.zone - b.zone);
  }
  if (response.heart_rate?.length) result.heartRate = summarize(response.heart_rate);
  if (response.power?.length) result.power = summarize(response.power);
  if (response.pace?.length) result.pace = summarize(response.pace);
  return result;
}

export async function fetchProfile(timezone?: string): Promise<Profile> {
  const params = timezone ? new URLSearchParams({ timezone }) : null;
  const data = await apiCall(params ? `/profile/?${params}` : "/profile/");
  return validateResponse(data, ProfileValidator, "fetchProfile");
}

export async function fetchTrainingDays(year: number, timezone: string, sport?: Sport): Promise<TrainingDay[]> {
  const params = new URLSearchParams({ year: String(year), timezone });
  if (sport) params.set("sport", sport);
  const data = await apiCall(`/profile/consistency/?${params}`);
  return validateResponse(data, TrainingDays, "fetchTrainingDays");
}

export async function fetchWeeks(offset = 0, limit = 5): Promise<WeeksResponse> {
  const params = new URLSearchParams();
  params.append("offset", offset.toString());
  params.append("limit", limit.toString());
  const data = await apiCall(`/weeks/?${params.toString()}`);
  return validateResponse(data, WeeksResponseValidator, "fetchWeeks");
}

export async function fetchFitnessScores(zone?: string): Promise<FitnessScoresResponse> {
  const data = await apiCall(`/fitness/scores/${zone ? `?week_zone=${encodeURIComponent(zone)}` : ""}`);
  return validateResponse(data, FitnessScoresResponseValidator, "fetchFitnessScores");
}

export async function fetchFitnessZones(zone?: string): Promise<FitnessZonesResponse> {
  const data = await apiCall(`/fitness/zones/${zone ? `?week_zone=${encodeURIComponent(zone)}` : ""}`);
  return validateResponse(data, FitnessZonesResponseValidator, "fetchFitnessZones");
}

export async function fetchFitnessFtp(): Promise<FitnessFtpResponse> {
  const data = await apiCall("/fitness/ftp/");
  return validateResponse(data, FitnessFtpResponseValidator, "fetchFitnessFtp");
}

export async function fetchBestPerformances(
  sport: string,
  distance?: string,
  time?: string,
  year?: number,
): Promise<BestPerformanceResponse> {
  const params = new URLSearchParams({ sport });
  if (distance) params.append("distance", distance);
  if (time) params.append("time", time);
  if (year) params.append("year", year.toString());

  const data = await apiCall(`/best/?${params.toString()}`);
  return validateResponse(data, BestPerformanceResponseValidator, "fetchBestPerformances");
}

export async function fetchPowerProfile(): Promise<PowerProfileResponse> {
  const data = await apiCall("/best/power-profile/");
  return validateResponse(data, PowerProfileResponseValidator, "fetchPowerProfile");
}

export async function uploadActivity(fitFile: File, title: string, race: boolean, description = ""): Promise<Activity> {
  const formData = new FormData();
  formData.append("fit_file", fitFile);
  formData.append("title", title);
  if (description) formData.append("description", description);
  formData.append("race", race.toString());

  const token = getAuthToken();

  if (!token) {
    throw new Error("No valid authentication token available");
  }

  const response = await axios.post(`${API_URL}/activities/`, formData, {
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "multipart/form-data",
    },
  });

  return validateResponse(response.data, ActivityValidator, "uploadActivity");
}

export async function updateActivity(id: string, updates: ActivityUpdate): Promise<Activity> {
  const token = getAuthToken();

  if (!token) {
    throw new Error("No valid authentication token available");
  }

  const response = await axios.patch(`${API_URL}/activities/${id}/`, updates, {
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });

  return validateResponse(response.data, ActivityValidator, "updateActivity");
}

export async function deleteActivity(id: string): Promise<void> {
  const token = getAuthToken();

  if (!token) {
    throw new Error("No valid authentication token available");
  }

  await axios.delete(`${API_URL}/activities/${id}/`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function fetchCurrentUser(): Promise<User> {
  const data = await apiCall("/users/me/");
  return validateResponse(data, UserValidator, "fetchCurrentUser");
}

export async function updateUser(updates: UserUpdate): Promise<User> {
  const token = getAuthToken();

  if (!token) {
    throw new Error("No valid authentication token available");
  }

  const response = await axios.patch(`${API_URL}/users/me/`, updates, {
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });

  return validateResponse(response.data, UserValidator, "updateUser");
}

export function buildMcpUrl(base: string): string {
  return `${base.replace(/\/+$/, "")}/mcp`;
}

export const MCP_URL = buildMcpUrl(API_URL || window.location.origin);

export async function fetchApiTokens(): Promise<ApiToken[]> {
  const data = await apiCall("/tokens/");
  return validateResponse(data, ApiTokenValidator.array(), "fetchApiTokens");
}

export async function createApiToken(name: string): Promise<ApiTokenCreated> {
  const token = getAuthToken();

  if (!token) {
    throw new Error("No valid authentication token available");
  }

  const response = await axios.post(
    `${API_URL}/tokens/`,
    { name },
    { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } },
  );

  return validateResponse(response.data, ApiTokenCreatedValidator, "createApiToken");
}

export async function deleteApiToken(id: string): Promise<void> {
  const token = getAuthToken();

  if (!token) {
    throw new Error("No valid authentication token available");
  }

  await axios.delete(`${API_URL}/tokens/${id}/`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function authenticateWithGoogle(userData: UserCreate): Promise<GoogleAuthResponse> {
  const response = await axios.post(`${API_URL}/auth/google/`, userData, {
    headers: {
      "Content-Type": "application/json",
    },
  });

  return validateResponse(response.data, GoogleAuthResponseValidator, "authenticateWithGoogle");
}

export async function fetchHeatmap(): Promise<HeatmapResponse> {
  const data = await apiCall("/heatmap/");
  return validateResponse(data, HeatmapResponseValidator, "fetchHeatmap");
}
