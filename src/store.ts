import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { User, Token } from "./types";

export type LogView = "list" | "weekly" | "calendar";
export const defaultColumns = [
  "total_distance",
  "total_timer_time",
  "avg_speed",
  "avg_heart_rate",
  "training_stress_score",
];

interface LogPreferences {
  view: LogView;
  columns: string[];
  setView: (view: LogView) => void;
  setColumns: (columns: string[]) => void;
}

export const useActivitiesStore = create<LogPreferences>()(
  persist(
    (set) => ({
      view: "list",
      columns: defaultColumns,
      setView: (view) => set({ view }),
      setColumns: (columns) => set({ columns }),
    }),
    { name: "stride-log-preferences" },
  ),
);

interface BestFilterState {
  sport: string;
  distance: string;
  time: string;
  year: string;
  setSport: (sport: string) => void;
  setDistance: (distance: string) => void;
  setTime: (time: string) => void;
  setYear: (year: string) => void;
}

export const useBestStore = create<BestFilterState>((set) => ({
  sport: "running",
  distance: "",
  time: "42.195",
  year: "all",
  setSport: (sport) =>
    set(sport === "cycling" ? { sport, distance: "1", time: "" } : { sport, distance: "", time: "42.195" }),
  setDistance: (distance) => set({ distance }),
  setTime: (time) => set({ time }),
  setYear: (year) => set({ year }),
}));

interface AuthState {
  user: User | null;
  token: string | null;
  tokenExpiry: number | null;
  logout: () => void;
  setUser: (user: User | null) => void;
  setToken: (token: string | null) => void;
  setAuth: (user: User, token: Token) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      token: null,
      tokenExpiry: null,
      logout: () => {
        set({
          user: null,
          token: null,
          tokenExpiry: null,
        });
      },
      setUser: (user) => set({ user }),
      setToken: (token) => set({ token }),
      setAuth: (user: User, token: Token) => {
        const expiry = Date.now() + token.expires_in * 1000;
        set({
          user,
          token: token.access_token,
          tokenExpiry: expiry,
        });
      },
    }),
    {
      name: "auth-storage",
      partialize: (state) => ({
        user: state.user,
        token: state.token,
        tokenExpiry: state.tokenExpiry,
      }),
    },
  ),
);
