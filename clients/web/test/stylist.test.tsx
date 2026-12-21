import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OutfitStylist } from "@/components/OutfitStylist";
import { saveSession } from "@/lib/session";

const API = "http://localhost:8080/api/v1";
const product = (id: string, name: string, category: string) => ({
  id, brand: "Northbound", name, description: null, department: "Men", category, price: 1899, mrp: 2499,
  colours: [{ name: "Sky", hex: "#9CC3E6" }], sizes: ["M"], tryOnReady: true, rating: null, images: [{ id: "i", url: `/api/v1/products/${id}/images/i` }],
});

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("AI outfit stylist", () => {
  it("asks guests to sign in before calling the stylist", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<OutfitStylist />);
    await userEvent.setup().click(screen.getByRole("button", { name: /Style me/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("Sign in to use the stylist.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the brief and shows each look's pieces, what's missing and why it works", async () => {
    saveSession({ accessToken: "tok", refreshToken: "r" });
    let sent: unknown;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe(`${API}/assistant/outfits`);
      sent = JSON.parse(init!.body as string);
      return new Response(JSON.stringify({ outfits: [{
        name: "Mall Day Minimal",
        pieces: [{ slot: "TOP", colour: "Sky", note: "Sleeves rolled twice", product: product("p1", "Oxford cotton shirt", "Casual wear") }],
        missing: ["Bag: black crossbody"],
        why: "Easy separates for quick fitting-room changes.",
      }] }), { status: 200, headers: { "content-type": "application/json" } });
    }));
    const user = userEvent.setup();
    render(<OutfitStylist />);
    await user.click(screen.getByRole("button", { name: /Party/ }));
    await user.click(screen.getByRole("button", { name: "Men" }));
    await user.type(screen.getByRole("textbox", { name: /Weather/ }), "Cool evening");
    await user.click(screen.getByRole("button", { name: /Style me/ }));

    expect(await screen.findByRole("article", { name: "Mall Day Minimal" })).toBeInTheDocument();
    expect(sent).toEqual({ occasion: "party", department: "Men", weather: "Cool evening", count: 2 });
    expect(screen.getByRole("link", { name: "Northbound · Oxford cotton shirt" })).toHaveAttribute("href", "/products/p1");
    expect(screen.getByText("Bag: black crossbody")).toBeInTheDocument();
    expect(screen.getByText(/quick fitting-room changes/)).toBeInTheDocument();
  });
});
