import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AddProductForm } from "@/components/AddProductForm";
import { checkImages } from "@/lib/catalog";
import { saveSession } from "@/lib/session";

const json = (status: number, body: unknown, type = "application/json") =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": type } });
const listed = {
  id: "01940000-0000-7000-8000-00000000000a", brand: "Fabindia", name: "Cotton kurta", description: null, department: "Women",
  category: "Ethnic wear", price: 1299, mrp: 1999, colours: [{ name: "Indigo", hex: "#293359" }], sizes: ["S", "M"], tryOnReady: false, rating: null, images: [],
};

beforeEach(() => {
  sessionStorage.clear();
  saveSession({ accessToken: "tok", refreshToken: "r" });
});
afterEach(() => vi.unstubAllGlobals());

async function fill() {
  await userEvent.type(screen.getByLabelText("Brand"), "Fabindia");
  await userEvent.type(screen.getByLabelText("Product name"), "Cotton kurta");
  await userEvent.selectOptions(screen.getByLabelText("Category"), "Ethnic wear");
  await userEvent.type(screen.getByLabelText("Price (₹)"), "1299");
  await userEvent.type(screen.getByLabelText("MRP (₹, optional)"), "1999");
  await userEvent.click(screen.getByLabelText("S"));
  await userEvent.click(screen.getByLabelText("M"));
  await userEvent.type(screen.getByLabelText("Colour 1 name"), "Indigo");
  await userEvent.click(screen.getByRole("button", { name: "List product" }));
}

describe("AddProductForm", () => {
  it("lists the product and reports it as live", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(201, listed));
    vi.stubGlobal("fetch", fetchMock);
    const onListed = vi.fn();
    render(<AddProductForm onListed={onListed} onSignedOut={vi.fn()} />);
    await fill();
    expect(await screen.findByRole("status")).toHaveTextContent("Cotton kurta is now live in the shop.");
    expect(onListed).toHaveBeenCalledWith(listed);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      brand: "Fabindia", name: "Cotton kurta", description: null, department: "Women", category: "Ethnic wear",
      price: 1299, mrp: 1999, sizes: ["S", "M"], colours: [{ name: "Indigo", hex: "#293359" }], tryOnReady: false,
    });
    expect(screen.getByLabelText("Brand")).toHaveValue("");
  });

  it("shows each server field error next to its field", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(422, {
      title: "Invalid request", errors: { mrp: "MRP must be at least the price.", colours: "Colour names must be different." },
    }, "application/problem+json")));
    render(<AddProductForm onListed={vi.fn()} onSignedOut={vi.fn()} />);
    await fill();
    expect(await screen.findByText("MRP must be at least the price.")).toBeInTheDocument();
    expect(screen.getByLabelText("MRP (₹, optional)")).toHaveAccessibleDescription("MRP must be at least the price.");
    expect(screen.getByText("Colour names must be different.")).toBeInTheDocument();
  });

  it("adds and removes colour rows", async () => {
    render(<AddProductForm onListed={vi.fn()} onSignedOut={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Add colour" }));
    expect(screen.getByLabelText("Colour 2 name")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove colour 2" }));
    expect(screen.queryByLabelText("Colour 2 name")).not.toBeInTheDocument();
  });

  it("uploads the chosen photos once the product is listed", async () => {
    const withPhoto = { ...listed, images: [{ id: "i1", url: `/api/v1/products/${listed.id}/images/i1` }] };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(201, listed))
      .mockResolvedValueOnce(json(200, withPhoto));
    vi.stubGlobal("fetch", fetchMock);
    const onListed = vi.fn();
    render(<AddProductForm onListed={onListed} onSignedOut={vi.fn()} />);
    const photo = new File([new Uint8Array([0xff, 0xd8, 0xff])], "front.jpg", { type: "image/jpeg" });
    await userEvent.upload(screen.getByLabelText(/^Photos/), photo);
    await fill();
    await screen.findByRole("status");
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe(`http://localhost:8080/api/v1/vendors/me/products/${listed.id}/images`);
    expect((init.body as FormData).getAll("images")).toHaveLength(1);
    expect(init.headers["Content-Type"]).toBeUndefined(); // the browser adds the multipart boundary
    expect(onListed).toHaveBeenCalledWith(withPhoto);
  });

  it("refuses photos that break the limits before uploading anything", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<AddProductForm onListed={vi.fn()} onSignedOut={vi.fn()} />);
    const big = new File([new Uint8Array(2 * 1024 * 1024 + 1)], "huge.jpg", { type: "image/jpeg" });
    await userEvent.upload(screen.getByLabelText(/^Photos/), big);
    await fill();
    expect(await screen.findByText("huge.jpg is over 2 MB.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("checkImages", () => {
  const jpg = (name: string) => new File(["x"], name, { type: "image/jpeg" });
  it("checks count, type and size", () => {
    expect(checkImages([jpg("a.jpg")])).toBeNull();
    expect(checkImages([jpg("a.jpg"), jpg("b.jpg")], 4)).toBe("A product can have at most 5 images (it has 4).");
    expect(checkImages([new File(["<svg/>"], "x.svg", { type: "image/svg+xml" })])).toBe("x.svg isn't a JPEG, PNG or WebP image.");
  });
});
