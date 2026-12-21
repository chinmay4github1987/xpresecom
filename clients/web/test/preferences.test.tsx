import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PreferencesForm } from "@/components/PreferencesForm";
import { saveSession } from "@/lib/session";

const json = (status: number, body: unknown, type = "application/json") =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": type } });
const empty = { preferredSize: null, city: null, updatedAt: null };

beforeEach(() => {
  sessionStorage.clear();
  saveSession({ accessToken: "tok", refreshToken: "r" });
});
afterEach(() => vi.unstubAllGlobals());

describe("PreferencesForm", () => {
  it("loads saved preferences with the bearer token", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(200, { preferredSize: "L", city: "Pune", updatedAt: "2026-12-21T06:00:00Z" }));
    vi.stubGlobal("fetch", fetchMock);
    render(<PreferencesForm onSignedOut={vi.fn()} />);
    expect(await screen.findByLabelText("Preferred size")).toHaveValue("L");
    expect(screen.getByLabelText("City")).toHaveValue("Pune");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:8080/api/v1/customers/me/profile");
    expect(init.headers.Authorization).toBe("Bearer tok");
  });

  it("saves size and city with PUT", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(200, empty))
      .mockResolvedValueOnce(json(200, { preferredSize: "M", city: "Bengaluru", updatedAt: "2026-12-21T06:00:00Z" }));
    vi.stubGlobal("fetch", fetchMock);
    render(<PreferencesForm onSignedOut={vi.fn()} />);
    await userEvent.selectOptions(await screen.findByLabelText("Preferred size"), "M");
    await userEvent.type(screen.getByLabelText("City"), "  Bengaluru ");
    await userEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Preferences saved.");
    const [, init] = fetchMock.mock.calls[1];
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({ preferredSize: "M", city: "Bengaluru" });
  });

  it("sends null to clear both fields", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(200, { preferredSize: "S", city: "Pune", updatedAt: "2026-12-21T06:00:00Z" }))
      .mockResolvedValueOnce(json(200, empty));
    vi.stubGlobal("fetch", fetchMock);
    render(<PreferencesForm onSignedOut={vi.fn()} />);
    await userEvent.selectOptions(await screen.findByLabelText("Preferred size"), "");
    await userEvent.clear(screen.getByLabelText("City"));
    await userEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    await screen.findByRole("status");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ preferredSize: null, city: null });
  });

  it("shows a server validation error next to the field", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(json(200, empty))
      .mockResolvedValueOnce(json(422, { title: "Invalid request", errors: { city: "City is too long." } }, "application/problem+json")));
    render(<PreferencesForm onSignedOut={vi.fn()} />);
    await userEvent.type(await screen.findByLabelText("City"), "Somewhere");
    await userEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    expect(await screen.findByText("City is too long.")).toBeInTheDocument();
    expect(screen.getByLabelText("City")).toHaveAttribute("aria-invalid", "true");
  });

  it("reports signed out when the session cannot be refreshed", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => json(401, { title: "Unauthorized" }, "application/problem+json")));
    const onSignedOut = vi.fn();
    render(<PreferencesForm onSignedOut={onSignedOut} />);
    await vi.waitFor(() => expect(onSignedOut).toHaveBeenCalled());
  });
});
