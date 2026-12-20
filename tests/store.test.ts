import { describe, it, expect, beforeEach, vi } from "vitest";
import { useActivitiesStore, useAuthStore } from "../src/store";
import type { User, Token } from "../src/types";

const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: vi.fn((key: string) => store[key] || null),
    setItem: vi.fn((key: string, value: string) => {
      store[key] = value;
    }),
    removeItem: vi.fn((key: string) => {
      const { [key]: _removed, ...rest } = store;
      void _removed;
      store = rest;
    }),
    clear: vi.fn(() => {
      store = {};
    }),
  };
})();

Object.defineProperty(globalThis, "localStorage", {
  value: localStorageMock,
});

describe("useActivitiesStore", () => {
  it("remembers the preferred view and columns without storing search terms", () => {
    const store = useActivitiesStore.getState();
    expect(store.view).toBe("list");
    store.setView("weekly");
    store.setColumns(["total_distance"]);
    expect(useActivitiesStore.getState()).toMatchObject({ view: "weekly", columns: ["total_distance"] });
    expect(useActivitiesStore.persist.getOptions().name).toBe("stride-log-preferences");
  });
});

describe("useAuthStore", () => {
  beforeEach(() => {
    localStorageMock.clear();
    useAuthStore.setState({
      user: null,
      token: null,
      tokenExpiry: null,
    });
  });

  const createMockUser = (): User => ({
    id: "user-123",
    first_name: "John",
    last_name: "Doe",
    email: "john@example.com",
    google_id: "google-123",
    google_picture: "https://example.com/pic.jpg",
    map: "leaflet",
    running_enabled: true,
    cycling_enabled: true,
    swimming_enabled: true,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
  });

  const createMockToken = (): Token => ({
    access_token: "test-token-123",
    token_type: "bearer",
    expires_in: 3600,
  });

  describe("initial state", () => {
    it("has null user by default", () => {
      expect(useAuthStore.getState().user).toBeNull();
    });

    it("has null token by default", () => {
      expect(useAuthStore.getState().token).toBeNull();
    });

    it("has null tokenExpiry by default", () => {
      expect(useAuthStore.getState().tokenExpiry).toBeNull();
    });
  });

  describe("setUser", () => {
    it("updates user", () => {
      const user = createMockUser();
      useAuthStore.getState().setUser(user);
      expect(useAuthStore.getState().user).toEqual(user);
    });

    it("clears user when set to null", () => {
      const user = createMockUser();
      useAuthStore.getState().setUser(user);
      useAuthStore.getState().setUser(null);
      expect(useAuthStore.getState().user).toBeNull();
    });
  });

  describe("setToken", () => {
    it("updates token", () => {
      useAuthStore.getState().setToken("new-token");
      expect(useAuthStore.getState().token).toBe("new-token");
    });

    it("clears token when set to null", () => {
      useAuthStore.getState().setToken("test-token");
      useAuthStore.getState().setToken(null);
      expect(useAuthStore.getState().token).toBeNull();
    });
  });

  describe("setAuth", () => {
    it("sets user, token, and calculates expiry", () => {
      const user = createMockUser();
      const token = createMockToken();
      const beforeTime = Date.now();

      useAuthStore.getState().setAuth(user, token);

      const state = useAuthStore.getState();
      expect(state.user).toEqual(user);
      expect(state.token).toBe("test-token-123");
      expect(state.tokenExpiry).toBeGreaterThanOrEqual(beforeTime + 3600 * 1000);
    });

    it("calculates correct expiry based on expires_in", () => {
      const user = createMockUser();
      const token: Token = {
        access_token: "token",
        token_type: "bearer",
        expires_in: 7200,
      };
      const beforeTime = Date.now();

      useAuthStore.getState().setAuth(user, token);

      const state = useAuthStore.getState();
      expect(state.tokenExpiry).toBeGreaterThanOrEqual(beforeTime + 7200 * 1000);
      expect(state.tokenExpiry).toBeLessThanOrEqual(Date.now() + 7200 * 1000 + 100);
    });
  });

  describe("logout", () => {
    it("clears all auth data", () => {
      const user = createMockUser();
      const token = createMockToken();
      useAuthStore.getState().setAuth(user, token);

      useAuthStore.getState().logout();

      const state = useAuthStore.getState();
      expect(state.user).toBeNull();
      expect(state.token).toBeNull();
      expect(state.tokenExpiry).toBeNull();
    });

    it("clears auth data when only user was set", () => {
      useAuthStore.getState().setUser(createMockUser());

      useAuthStore.getState().logout();

      expect(useAuthStore.getState().user).toBeNull();
    });
  });
});
