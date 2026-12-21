import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Reviews } from "@/components/Reviews";
import { REVIEW_EVENT } from "@/lib/api/reviews";
import { saveSession } from "@/lib/session";

const API = "http://localhost:8080/api/v1";
const ID = "01940000-0000-7000-8000-000000000005";
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const asha = { id: "r1", rating: 4, comment: "Crisp oxford, true to size.", author: "Asha R.", city: "Pune", verifiedSize: "M", mine: false, createdAt: "2026-12-21T08:00:00Z", edited: false };
const empty = { summary: { average: null, count: 0, histogram: [0, 0, 0, 0, 0] }, reviews: [] };

function api(routes: Record<string, (body: unknown) => Response>) {
  const calls: { key: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${url.replace(API, "")}`;
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ key, body });
    if (!routes[key]) throw new Error(`Unexpected ${key}`);
    return routes[key](body);
  }));
  return calls;
}

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("Ratings & reviews", () => {
  it("shows the rating bars and each reviewer's profile, and asks guests to sign in", async () => {
    api({ [`GET /products/${ID}/reviews`]: () => json(200, { summary: { average: 4, count: 1, histogram: [0, 1, 0, 0, 0] }, reviews: [asha] }) });
    render(<Reviews productId={ID} />);
    expect(await screen.findByText("Asha R.")).toBeInTheDocument();
    expect(screen.getByText("Pune · 21 Dec 2026")).toBeInTheDocument();
    expect(screen.getByText(/Verified buyer · size M/)).toBeInTheDocument();
    expect(screen.getByRole("meter", { name: "4 star reviews" })).toHaveAttribute("aria-valuenow", "1");
    expect(screen.getByRole("link", { name: "Sign in to write a review" })).toHaveAttribute("href", "/login");
  });

  it("posts stars with a comment and announces the new rating", async () => {
    saveSession({ accessToken: "tok", refreshToken: "r" });
    const mine = { ...asha, id: "r2", author: "Ravi K.", city: "Mysuru", verifiedSize: null, mine: true, rating: 5, comment: "Lovely fabric, fits well." };
    const calls = api({
      [`GET /products/${ID}/reviews`]: () => json(200, empty),
      [`PUT /products/${ID}/reviews/me`]: () => json(200, { summary: { average: 5, count: 1, histogram: [1, 0, 0, 0, 0] }, reviews: [mine] }),
    });
    const announced = vi.fn();
    window.addEventListener(REVIEW_EVENT, announced);
    const user = userEvent.setup();
    render(<Reviews productId={ID} />);

    await user.click(await screen.findByRole("button", { name: "Write a review" }));
    await user.click(screen.getByRole("button", { name: "Post review" }));
    expect(screen.getByText("Choose from 1 to 5 stars.")).toBeInTheDocument();
    expect(calls.some((c) => c.key.startsWith("PUT"))).toBe(false);

    await user.click(screen.getByRole("radio", { name: "5 stars, Loved it" }));
    await user.type(screen.getByRole("textbox", { name: /Your review/ }), "Lovely fabric, fits well.");
    await user.click(screen.getByRole("button", { name: "Post review" }));

    expect(await screen.findByText("Ravi K.")).toBeInTheDocument();
    expect(calls.find((c) => c.key.startsWith("PUT"))?.body).toEqual({ rating: 5, comment: "Lovely fabric, fits well." });
    expect(announced).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Edit your review" })).toBeInTheDocument();
    window.removeEventListener(REVIEW_EVENT, announced);
  });
});
