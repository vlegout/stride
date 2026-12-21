import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ApiTokens from "../../src/components/ApiTokens";
import * as api from "../../src/api";

vi.mock("../../src/api", () => ({
  MCP_URL: "https://api.example.com/mcp",
  fetchApiTokens: vi.fn(),
  createApiToken: vi.fn(),
  deleteApiToken: vi.fn(),
}));

const token = {
  id: "t1",
  name: "Claude Desktop",
  prefix: "stride_abcde",
  created_at: "2026-12-01T10:00:00Z",
  last_used_at: null,
};

function renderTokens() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ApiTokens />
    </QueryClientProvider>,
  );
}

describe("ApiTokens", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.fetchApiTokens).mockResolvedValue([token]);
  });

  afterEach(() => cleanup());

  it("shows the MCP URL and existing tokens", async () => {
    renderTokens();
    expect(screen.getByDisplayValue("https://api.example.com/mcp")).toBeInTheDocument();
    expect(await screen.findByText("Claude Desktop")).toBeInTheDocument();
    expect(screen.getByText(/stride_abcde… · created .* · never used/)).toBeInTheDocument();
  });

  it("creates a token and shows it once", async () => {
    vi.mocked(api.createApiToken).mockResolvedValue({ ...token, id: "t2", name: "ChatGPT", token: "stride_secret" });
    renderTokens();
    const button = screen.getByRole("button", { name: "Create token" });
    expect(button).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Token name"), { target: { value: " ChatGPT " } });
    fireEvent.click(button);

    expect(await screen.findByDisplayValue("stride_secret")).toBeInTheDocument();
    expect(vi.mocked(api.createApiToken).mock.calls[0][0]).toBe("ChatGPT");
    expect(screen.getByLabelText("Token name")).toHaveValue("");
    await waitFor(() => expect(api.fetchApiTokens).toHaveBeenCalledTimes(2));
  });

  it("revokes a token after confirmation", async () => {
    vi.mocked(api.deleteApiToken).mockResolvedValue();
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderTokens();
    const revoke = await screen.findByRole("button", { name: "Revoke Claude Desktop" });

    fireEvent.click(revoke);
    expect(api.deleteApiToken).not.toHaveBeenCalled();

    fireEvent.click(revoke);
    await waitFor(() => expect(vi.mocked(api.deleteApiToken).mock.calls[0][0]).toBe("t1"));
    confirm.mockRestore();
  });

  it("reports a failed creation", async () => {
    vi.mocked(api.createApiToken).mockRejectedValue(new Error("nope"));
    renderTokens();
    fireEvent.change(screen.getByLabelText("Token name"), { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: "Create token" }));
    expect(await screen.findByText("Could not create the token.")).toBeInTheDocument();
  });
});
