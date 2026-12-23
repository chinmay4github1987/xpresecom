import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AssistantFab } from "@/components/Assistant";
import { recentTurns, type ChatMessage } from "@/lib/api/assistant";
import { saveSession } from "@/lib/session";

const json = (status: number, body: unknown, type = "application/json") =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": type } });
const product = {
  id: "01940000-0000-7000-8000-000000000001", brand: "Meher Studio", name: "Linen wrap midi dress", description: null, department: "Women",
  category: "Dresses", price: 2399, mrp: 3999, colours: [], sizes: ["M"], tryOnReady: true, rating: null, images: [],
};

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("Ask Xpres", () => {
  it("opens and closes from the button", async () => {
    render(<AssistantFab />);
    const button = screen.getByRole("button", { name: /Ask Xpres/ });
    await userEvent.click(button);
    expect(screen.getByRole("dialog", { name: "Ask Xpres" })).toBeInTheDocument();
    expect(button).toHaveAttribute("aria-expanded", "true");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks a signed-out shopper to sign in", async () => {
    render(<AssistantFab />);
    await userEvent.click(screen.getByRole("button", { name: /Ask Xpres/ }));
    expect(await screen.findByText(/Sign in to chat with Xpres/)).toBeInTheDocument();
  });

  it("sends the question and shows the reply with linked products", async () => {
    saveSession({ accessToken: "tok", refreshToken: "r" });
    const fetchMock = vi.fn().mockResolvedValue(json(200, { reply: "Try this linen midi.", products: [product] }));
    vi.stubGlobal("fetch", fetchMock);
    render(<AssistantFab />);
    await userEvent.click(screen.getByRole("button", { name: /Ask Xpres/ }));
    await userEvent.type(await screen.findByLabelText("Message Xpres"), "a summer dress{Enter}");
    expect(await screen.findByText("Try this linen midi.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Linen wrap midi dress/ })).toHaveAttribute("href", `/products/${product.id}`);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:8080/api/v1/assistant/chat");
    expect(JSON.parse(init.body)).toEqual({ messages: [{ role: "user", content: "a summer dress" }] });
  });

  it("keeps the question for a retry when the assistant is unavailable", async () => {
    saveSession({ accessToken: "tok", refreshToken: "r" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      json(503, { title: "Assistant unavailable", detail: "The assistant isn't set up on this server yet." }, "application/problem+json"),
    ));
    render(<AssistantFab />);
    await userEvent.click(screen.getByRole("button", { name: /Ask Xpres/ }));
    await userEvent.type(await screen.findByLabelText("Message Xpres"), "hello{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("The assistant isn't set up on this server yet.");
    expect(screen.getByLabelText("Message Xpres")).toHaveValue("hello");
  });
});

describe("recentTurns", () => {
  it("keeps the latest 21 messages and never starts with the assistant", () => {
    const turns: ChatMessage[] = Array.from({ length: 24 }, (_, i) => ({ role: i % 2 === 0 ? "user" : "assistant", content: `m${i}` }));
    turns.push({ role: "user", content: "last" });
    const recent = recentTurns(turns);
    expect(recent[0].role).toBe("user");
    expect(recent.at(-1)?.content).toBe("last");
    expect(recent.length).toBeLessThanOrEqual(21);
  });
});
