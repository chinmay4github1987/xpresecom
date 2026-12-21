import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError, login, me } from "@/lib/api/auth";
import { LoginForm } from "@/components/LoginForm";
import { RegisterForm } from "@/components/RegisterForm";
import { loadProfile, readSession, saveSession } from "@/lib/session";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const json = (status: number, body: unknown, type = "application/json") =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": type } });
const tokens = (access = "tok", refresh = "r") => ({ accessToken: access, refreshToken: refresh, expiresIn: 900, tokenType: "Bearer" });
const profile = { id: "u1", email: "c@x.in", fullName: "Asha", phone: null, roles: ["CUSTOMER"], status: "ACTIVE", createdAt: "2026-12-21T06:00:00Z" };

beforeEach(() => {
  push.mockReset();
  sessionStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe("auth client", () => {
  it("posts credentials to /auth/login and returns the token pair", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(200, tokens("a")));
    const result = await login({ email: "c@x.in", password: "correct-horse" }, fetchMock);
    expect(result.accessToken).toBe("a");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:8080/api/v1/auth/login");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ email: "c@x.in", password: "correct-horse" });
  });

  it("surfaces problem+json errors, including field errors", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      json(422, { title: "Invalid request", status: 422, detail: "email: bad", errors: { email: "Enter a valid email address." } }, "application/problem+json"),
    );
    const err = await login({ email: "nope", password: "x" }, fetchMock).catch((e: ApiError) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).fieldErrors).toEqual({ email: "Enter a valid email address." });
  });

  it("reports an unreachable API without pretending to sign in", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    await expect(login({ email: "c@x.in", password: "x".repeat(10) }, fetchMock)).rejects.toBeInstanceOf(ApiError);
  });

  it("sends the bearer token to /me", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(200, profile));
    await me("tok", fetchMock);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:8080/api/v1/me");
    expect(init.method).toBe("GET");
    expect(init.headers.Authorization).toBe("Bearer tok");
  });
});

describe("session", () => {
  it("is signed out with no stored session", async () => {
    expect(await loadProfile(vi.fn())).toBeNull();
  });

  it("refreshes an expired access token once and retries", async () => {
    saveSession(tokens("old", "r1"));
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(401, { title: "Unauthorized" }, "application/problem+json"))
      .mockResolvedValueOnce(json(200, tokens("new", "r2")))
      .mockResolvedValueOnce(json(200, profile));
    expect(await loadProfile(fetchMock)).toEqual(profile);
    expect(readSession()).toEqual({ accessToken: "new", refreshToken: "r2" });
  });

  it("clears the session when the refresh token is rejected too", async () => {
    saveSession(tokens("old", "r1"));
    const fetchMock = vi.fn().mockImplementation(async () => json(401, { title: "Unauthorized" }, "application/problem+json"));
    expect(await loadProfile(fetchMock)).toBeNull();
    expect(readSession()).toBeNull();
  });
});

describe("LoginForm", () => {
  it("shows a friendly message on 401 and stays on the page", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(401, { title: "Unauthorized" }, "application/problem+json")));
    render(<LoginForm />);
    await userEvent.type(screen.getByLabelText("Email"), "c@x.in");
    await userEvent.type(screen.getByLabelText("Password"), "wrong-password");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is incorrect.");
    expect(push).not.toHaveBeenCalled();
  });

  it("stores the session and goes to the home page on success", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(200, tokens())));
    render(<LoginForm />);
    await userEvent.type(screen.getByLabelText("Email"), "c@x.in");
    await userEvent.type(screen.getByLabelText("Password"), "correct-horse");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/"));
    expect(readSession()).toEqual({ accessToken: "tok", refreshToken: "r" });
  });
});

describe("RegisterForm", () => {
  const fill = async () => {
    await userEvent.type(screen.getByLabelText("Full name"), "Asha");
    await userEvent.type(screen.getByLabelText("Email"), "c@x.in");
    await userEvent.type(screen.getByLabelText("Phone (optional)"), "98765 43210");
    await userEvent.type(screen.getByLabelText("Password"), "correct-horse-battery");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
  };

  it("creates the account, signs in and goes home", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(201, tokens()));
    vi.stubGlobal("fetch", fetchMock);
    render(<RegisterForm />);
    await fill();
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/"));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:8080/api/v1/auth/register");
    expect(JSON.parse(init.body)).toEqual({ fullName: "Asha", email: "c@x.in", phone: "9876543210", password: "correct-horse-battery" });
  });

  it("shows server validation errors next to the field", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      json(422, { title: "Invalid request", errors: { phone: "Enter 10 to 15 digits, optionally starting with +." } }, "application/problem+json"),
    ));
    render(<RegisterForm />);
    await fill();
    expect(await screen.findByText("Enter 10 to 15 digits, optionally starting with +.")).toBeInTheDocument();
    expect(screen.getByLabelText("Phone (optional)")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Phone (optional)")).toHaveAccessibleDescription("Enter 10 to 15 digits, optionally starting with +.");
    expect(push).not.toHaveBeenCalled();
  });

  it("explains a taken email", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      json(409, { title: "Email already registered", detail: "An account with this email already exists." }, "application/problem+json"),
    ));
    render(<RegisterForm />);
    await fill();
    expect(await screen.findByRole("alert")).toHaveTextContent("An account with this email already exists.");
  });
});
