import { existsSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { IndianEdit } from "@/components/IndianEdit";
import type { Product } from "@/lib/catalog";
import { INDIAN_EDIT } from "@/lib/indianEdit";

const kurta = { id: INDIAN_EDIT[0].piece.productId, name: "Block-print kurta set", price: 1899, colours: [{ name: "Indigo", hex: "#000" }] } as unknown as Product;

describe("the Indian edit", () => {
  it("prices and links only pictures of pieces on sale", () => {
    render(<IndianEdit products={[kurta]} />);
    expect(screen.getByRole("link", { name: /Block-print kurta set/ })).toHaveAttribute("href", `/products/${kurta.id}`);
    expect(screen.getAllByText("Style inspiration")).toHaveLength(INDIAN_EDIT.length - 1);
    expect(screen.queryByRole("link", { name: /saree/i })).toBeNull();
  });

  it("has every picture", () => {
    for (const { src } of INDIAN_EDIT) expect(existsSync(`public${src}`), src).toBe(true);
  });
});
