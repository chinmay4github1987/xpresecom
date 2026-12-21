import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError, login } from "@/lib/api/auth";
import { LoginForm } from "@/components/LoginForm";

const json = (status: number, body: unknown, type = "application/json") =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": type } });

describe("auth client", () => {
  it("posts credentials to /auth/login and returns the token pair", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(200, { accessToken: "a", refreshToken: "r", expiresIn: 900, tokenType: "Bearer" }));
    const tokens = await login({ email: "c@x.in", password: "correct-horse" }, fetchMock);
    expect(tokens.accessToken).toBe("a");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:8080/api/v1/auth/login");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ email: "c@x.in", password: "correct-horse" });
  });

  it("surfaces problem+json errors", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(401, { title: "Unauthorized", status: 401, detail: "Bad credentials" }, "application/problem+json"));
    await expect(login({ email: "c@x.in", password: "nope-nope-nope" }, fetchMock)).rejects.toMatchObject({ status: 401, message: "Bad credentials" });
  });

  it("reports an unreachable API without pretending to sign in", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    await expect(login({ email: "c@x.in", password: "x".repeat(10) }, fetchMock)).rejects.toBeInstanceOf(ApiError);
  });
});

describe("LoginForm", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows a friendly message on 401", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(401, { title: "Unauthorized" }, "application/problem+json")));
    render(<LoginForm />);
    await userEvent.type(screen.getByLabelText("Email"), "c@x.in");
    await userEvent.type(screen.getByLabelText("Password"), "wrong-password");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is incorrect.");
  });

  it("passes the access token on success", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(200, { accessToken: "tok", refreshToken: "r", expiresIn: 900, tokenType: "Bearer" })));
    const onSignedIn = vi.fn();
    render(<LoginForm onSignedIn={onSignedIn} />);
    await userEvent.type(screen.getByLabelText("Email"), "c@x.in");
    await userEvent.type(screen.getByLabelText("Password"), "correct-horse");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Signed in.");
    expect(onSignedIn).toHaveBeenCalledWith("tok");
  });
});
