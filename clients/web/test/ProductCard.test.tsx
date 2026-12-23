import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProductCard } from "@/components/ProductCard";
import { discountPercent, formatInr, type Product } from "@/lib/catalog";

const product: Product = {
  id: "01940000-0000-7000-8000-000000000001", brand: "Meher Studio", name: "Linen wrap midi dress", description: null, price: 2399, mrp: 3999, department: "Women", category: "Dresses",
  colours: [{ name: "Sage", hex: "#A8B89E" }, { name: "Navy", hex: "#293359" }, { name: "Wine", hex: "#8C3345" }, { name: "Sand", hex: "#DBCDB3" }],
  sizes: ["S", "M"], tryOnReady: true, rating: { average: 4.4, count: 10 }, images: [],
};

describe("pricing helpers", () => {
  it("rounds the discount and ignores bad MRP", () => {
    expect(discountPercent(2399, 3999)).toBe(40);
    expect(discountPercent(500, 500)).toBe(0);
    expect(discountPercent(500, 0)).toBe(0);
  });
  it("formats rupees in Indian grouping", () => {
    expect(formatInr(123456)).toBe("₹1,23,456");
  });
});

describe("ProductCard", () => {
  it("shows brand, price, MRP, discount, try-on tag and extra colour count", () => {
    render(<ProductCard product={product} />);
    expect(screen.getByText("Meher Studio")).toBeInTheDocument();
    expect(screen.getByText("₹2,399")).toBeInTheDocument();
    expect(screen.getByText("₹3,999")).toBeInTheDocument();
    expect(screen.getByText("40% off")).toBeInTheDocument();
    expect(screen.getByText("Try on")).toBeInTheDocument();
    expect(screen.getByText("+1")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View Linen wrap midi dress" })).toHaveAttribute("href", "/products/01940000-0000-7000-8000-000000000001");
  });

  it("toggles wishlist state", async () => {
    render(<ProductCard product={product} />);
    const btn = screen.getByRole("button", { name: "Add to wishlist" });
    await userEvent.click(btn);
    expect(screen.getByRole("button", { name: "Remove from wishlist" })).toHaveAttribute("aria-pressed", "true");
  });

  it("hides the try-on tag for products that are not try-on ready", () => {
    render(<ProductCard product={{ ...product, tryOnReady: false }} />);
    expect(screen.queryByText("Try on")).not.toBeInTheDocument();
  });

  it("shows the vendor's photos, front and the hover view", () => {
    const pid = product.id;
    render(<ProductCard product={{ ...product, images: [
      { id: "i1", url: `/api/v1/products/${pid}/images/i1` }, { id: "i2", url: `/api/v1/products/${pid}/images/i2` },
    ] }} />);
    expect(screen.getByTestId("img-front")).toHaveAttribute("src", `http://localhost:8080/api/v1/products/${pid}/images/i1`);
    expect(screen.getByTestId("img-back")).toHaveAttribute("src", `http://localhost:8080/api/v1/products/${pid}/images/i2`);
  });
  it("says so when there is no photo yet", () => {
    render(<ProductCard product={product} />);
    expect(screen.getByTestId("img-front")).toHaveTextContent("No photo yet");
    expect(screen.queryByTestId("img-back")).not.toBeInTheDocument();
  });
});
