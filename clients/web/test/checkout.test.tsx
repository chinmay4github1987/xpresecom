import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BagView } from "@/components/BagView";
import { BuyBox } from "@/components/BuyBox";
import { CheckoutView } from "@/components/CheckoutView";
import { OpsConsole } from "@/components/OpsConsole";
import { OrderDetail } from "@/components/OrderDetail";
import { CART_EVENT } from "@/lib/api/cart";
import { saveSession } from "@/lib/session";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const API = "http://localhost:8080/api/v1";
const json = (status: number, body: unknown, type = "application/json") =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": type } });

const product = {
  id: "01940000-0000-7000-8000-000000000001", brand: "Meher Studio", name: "Linen wrap midi dress", description: null, department: "Women",
  category: "Dresses", price: 2399, mrp: 3999, colours: [{ name: "Sage", hex: "#A8B89E" }], sizes: ["S", "M"], tryOnReady: false, rating: null, images: [],
} as const;
const cart = (quantity = 1, extra: object = {}) => ({
  lines: [{ id: "line-1", productId: product.id, product, colour: "Sage", size: "M", quantity, lineTotal: 2399 * quantity, problem: null as string | null }],
  itemCount: quantity, subtotal: 2399 * quantity, mrpTotal: 3999 * quantity, deliveryFee: 0, total: 2399 * quantity, freeDeliveryFrom: 999, ready: true, ...extra,
});
const profile = (phoneVerified: boolean) => ({
  id: "u1", email: "asha@example.in", fullName: "Asha Rao", phone: phoneVerified ? "+919876543210" : null, phoneVerified,
  roles: ["CUSTOMER"], status: "ACTIVE", createdAt: "2026-12-01T00:00:00Z",
});
const order = (status: string, extra: object = {}) => ({
  id: "o1", number: "XE0000000042", status, paymentMethod: "COD", paymentStatus: "PENDING",
  items: [{ productId: product.id, brand: "Meher Studio", name: "Linen wrap midi dress", colour: "Sage", size: "M", quantity: 1, unitPrice: 2399, mrp: 3999, imageUrl: null, lineTotal: 2399 }],
  subtotal: 2399, mrpTotal: 3999, deliveryFee: 0, total: 2399,
  address: { fullName: "Asha Rao", phone: "+919876543210", line1: "12 MG Road", line2: null, city: "Bengaluru", state: "Karnataka", pincode: "560001" },
  placedAt: "2026-12-21T06:00:00Z", timeline: [{ status: "CONFIRMED", note: "Order placed.", at: "2026-12-21T06:00:00Z" }],
  cancellable: ["CONFIRMED", "PACKED", "PENDING_PAYMENT"].includes(status), deliveryOtp: null, payment: null, ...extra,
});

/** Routes fetch calls by method and path; each handler returns a Response. */
function api(routes: Record<string, (body: unknown) => Response>) {
  const calls: { key: string; body: unknown }[] = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${url.replace(API, "")}`;
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ key, body });
    const handler = routes[key];
    if (!handler) throw new Error(`Unexpected ${key}`);
    return handler(body);
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

beforeEach(() => {
  sessionStorage.clear();
  push.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("Add to bag", () => {
  it("asks a signed-out shopper to sign in", async () => {
    render(<BuyBox product={product as never} />);
    await userEvent.click(screen.getByRole("button", { name: "M" }));
    await userEvent.click(screen.getByRole("button", { name: "Add to bag" }));
    expect(screen.getByRole("status")).toHaveTextContent("Sign in to add items to your bag.");
  });

  it("adds the chosen colour and size and updates the bag count", async () => {
    saveSession({ accessToken: "tok", refreshToken: "r" });
    const calls = api({ "POST /cart/items": () => json(200, cart(1)) });
    const counts: number[] = [];
    const onCart = (e: Event) => counts.push((e as CustomEvent<number>).detail);
    window.addEventListener(CART_EVENT, onCart);
    render(<BuyBox product={product as never} />);
    await userEvent.click(screen.getByRole("button", { name: "M" }));
    await userEvent.click(screen.getByRole("button", { name: "Add to bag" }));
    expect(await screen.findByText(/Added Linen wrap midi dress · Sage · M to your bag/)).toBeInTheDocument();
    expect(calls[0].body).toEqual({ productId: product.id, colour: "Sage", size: "M", quantity: 1 });
    expect(counts).toEqual([1]);
    window.removeEventListener(CART_EVENT, onCart);
  });
});

describe("Bag", () => {
  it("changes quantity and removes lines", async () => {
    saveSession({ accessToken: "tok", refreshToken: "r" });
    const calls = api({
      "GET /cart": () => json(200, cart(1)),
      "PATCH /cart/items/line-1": () => json(200, cart(2)),
      "DELETE /cart/items/line-1": () => json(200, { ...cart(0), lines: [], itemCount: 0, total: 0, ready: false }),
    });
    render(<BagView />);
    await userEvent.click(await screen.findByRole("button", { name: "More of Linen wrap midi dress" }));
    expect(calls.find((c) => c.key.startsWith("PATCH"))?.body).toEqual({ quantity: 2 });
    expect(await screen.findByText("2 items")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove Linen wrap midi dress" }));
    expect(await screen.findByText("Your bag is empty.")).toBeInTheDocument();
  });

  it("blocks checkout while an item is unavailable", async () => {
    saveSession({ accessToken: "tok", refreshToken: "r" });
    const bad = cart(1, { ready: false });
    bad.lines[0] = { ...bad.lines[0], problem: "No longer available. Remove it to continue.", lineTotal: 0 };
    api({ "GET /cart": () => json(200, bad) });
    render(<BagView />);
    expect(await screen.findByText("No longer available. Remove it to continue.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Checkout" })).not.toBeInTheDocument();
  });
});

describe("Checkout", () => {
  async function fillAddress() {
    await userEvent.type(screen.getByLabelText("House, building and street"), "12 MG Road");
    await userEvent.type(screen.getByLabelText("City"), "Bengaluru");
    await userEvent.type(screen.getByLabelText("PIN code"), "560001");
    await userEvent.selectOptions(screen.getByLabelText("State"), "Karnataka");
  }

  it("verifies the phone with a code, then places a cash-on-delivery order", async () => {
    saveSession({ accessToken: "tok", refreshToken: "r" });
    const calls = api({
      "GET /me": () => json(200, profile(false)),
      "GET /cart": () => json(200, cart(1)),
      "GET /orders/payment-options": () => json(200, { cod: true, online: false, razorpayKeyId: null }),
      "POST /me/phone/otp": () => json(200, { phone: "+919876543210", expiresInSeconds: 600, resendInSeconds: 30 }),
      "POST /me/phone/verify": () => json(200, { phone: "+919876543210", phoneVerified: true }),
      "POST /orders": () => json(201, order("CONFIRMED")),
    });
    render(<CheckoutView />);
    const placeButton = await screen.findByRole("button", { name: /Place order/ });
    expect(placeButton).toBeDisabled();
    expect(screen.getByLabelText(/Pay online/)).toBeDisabled();

    await userEvent.type(screen.getByLabelText("Mobile number"), "98765 43210");
    await userEvent.click(screen.getByRole("button", { name: "Send code" }));
    await userEvent.type(await screen.findByLabelText("6-digit code"), "123456");
    await userEvent.click(screen.getByRole("button", { name: "Verify" }));
    expect(await screen.findByText("✓ Verified +919876543210")).toBeInTheDocument();
    expect(calls.find((c) => c.key === "POST /me/phone/verify")?.body).toEqual({ phone: "+919876543210", code: "123456" });

    await fillAddress();
    await userEvent.click(screen.getByRole("button", { name: /Place order/ }));
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/orders/o1?placed=1"));
    const placed = calls.find((c) => c.key === "POST /orders")!.body as Record<string, unknown>;
    expect(placed).toMatchObject({
      paymentMethod: "COD", expectedTotal: 2399,
      address: { fullName: "Asha Rao", line1: "12 MG Road", line2: null, city: "Bengaluru", state: "Karnataka", pincode: "560001" },
    });
    expect(placed.idempotencyKey).toEqual(expect.any(String));
  });

  it("shows address errors from the server next to the fields", async () => {
    saveSession({ accessToken: "tok", refreshToken: "r" });
    api({
      "GET /me": () => json(200, profile(true)),
      "GET /cart": () => json(200, cart(1)),
      "GET /orders/payment-options": () => json(200, { cod: true, online: true, razorpayKeyId: "rzp_test_x" }),
      "POST /orders": () => json(422, { title: "Invalid request", errors: { "address.pincode": "Enter a 6-digit PIN code." } }, "application/problem+json"),
    });
    render(<CheckoutView />);
    await screen.findByText("✓ Verified +919876543210");
    expect(screen.getByLabelText(/Pay online/)).toBeChecked();
    await fillAddress();
    await userEvent.click(screen.getByLabelText(/Cash on delivery/));
    await userEvent.click(screen.getByRole("button", { name: /Place order/ }));
    expect(await screen.findByText("Enter a 6-digit PIN code.")).toBeInTheDocument();
    expect(screen.getByLabelText("PIN code")).toHaveAccessibleDescription("Enter a 6-digit PIN code.");
    expect(push).not.toHaveBeenCalled();
  });
});

describe("Order page", () => {
  it("shows the delivery code while out for delivery", async () => {
    saveSession({ accessToken: "tok", refreshToken: "r" });
    api({ "GET /orders/o1": () => json(200, order("OUT_FOR_DELIVERY", { deliveryOtp: "4821" })) });
    render(<OrderDetail id="o1" justPlaced={false} />);
    expect(await screen.findByText("4821")).toBeInTheDocument();
    expect(screen.getByText("Out for delivery", { selector: "li" })).toHaveAttribute("aria-current", "step");
    expect(screen.queryByRole("button", { name: "Cancel order" })).not.toBeInTheDocument();
  });

  it("cancels after a confirmation step", async () => {
    saveSession({ accessToken: "tok", refreshToken: "r" });
    const calls = api({
      "GET /orders/o1": () => json(200, order("CONFIRMED")),
      "POST /orders/o1/cancel": () => json(200, order("CANCELLED", { paymentStatus: "VOID" })),
    });
    render(<OrderDetail id="o1" justPlaced />);
    expect(await screen.findByText("Thank you! Order XE0000000042 is placed.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel order" }));
    expect(calls.some((c) => c.key.includes("cancel"))).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Yes, cancel" }));
    expect(await screen.findByText("Cancelled", { selector: ".pill" })).toBeInTheDocument();
  });
});

describe("Deliveries console", () => {
  it("advances an order and confirms delivery with the customer's code", async () => {
    saveSession({ accessToken: "tok", refreshToken: "r" });
    const calls = api({
      "GET /me": () => json(200, { ...profile(true), roles: ["ADMIN"] }),
      "GET /admin/orders": () => json(200, [order("SHIPPED")]),
      "POST /admin/orders/o1/status": () => json(200, order("OUT_FOR_DELIVERY")),
      "POST /admin/orders/o1/deliver": (b) => (b as { otp: string }).otp === "4821"
        ? json(200, order("DELIVERED", { paymentStatus: "PAID" }))
        : json(422, { title: "Invalid request", errors: { otp: "Wrong code. 4 tries left." } }, "application/problem+json"),
    });
    render(<OpsConsole />);
    await userEvent.click(await screen.findByRole("button", { name: "Send out for delivery" }));
    const card = await screen.findByRole("article", { name: "Order XE0000000042" });
    await userEvent.type(within(card).getByLabelText("Customer's delivery code"), "1111");
    await userEvent.click(within(card).getByRole("button", { name: "Confirm delivery" }));
    expect(await within(card).findByText("Wrong code. 4 tries left.")).toBeInTheDocument();
    await userEvent.clear(within(card).getByLabelText("Customer's delivery code"));
    await userEvent.type(within(card).getByLabelText("Customer's delivery code"), "4821");
    await userEvent.click(within(card).getByRole("button", { name: "Confirm delivery" }));
    await vi.waitFor(() => expect(calls.filter((c) => c.key.endsWith("/deliver"))).toHaveLength(2));
    expect(calls.find((c) => c.key.endsWith("/status"))?.body).toEqual({ status: "OUT_FOR_DELIVERY" });
  });

  it("turns away accounts that aren't operations staff", async () => {
    saveSession({ accessToken: "tok", refreshToken: "r" });
    api({ "GET /me": () => json(200, profile(true)) });
    render(<OpsConsole />);
    expect(await screen.findByText("This console is for operations staff.")).toBeInTheDocument();
  });
});
