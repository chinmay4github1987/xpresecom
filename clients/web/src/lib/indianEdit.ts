import type { Product } from "./catalog";

/**
 * Indian wear on models, in public/lookbook. All the pictures are AI-made, in Canva. Each
 * shows one of our pieces; one that is no longer on sale is shown as inspiration, without a price or a link.
 */
type Picture = { src: string; alt: string; title: string; piece: { productId: string; colour: string } };

export const INDIAN_EDIT: Picture[] = [
  { src: "/lookbook/kurta-set-indigo.webp", title: "Block-print kurta set", alt: "Woman in an indigo block-print kurta set in a haveli courtyard", piece: { productId: "01940000-0000-7000-8000-000000000003", colour: "Indigo" } },
  { src: "/lookbook/kurta-churidar-maroon.webp", title: "Cotton kurta with churidar", alt: "Man in a maroon kurta and churidar in a courtyard dressed with marigolds", piece: { productId: "01940000-0000-7000-8000-000000000006", colour: "Maroon" } },
  { src: "/lookbook/saree.webp", title: "Silk saree", alt: "Woman in a wine silk saree with a gold zari border", piece: { productId: "01940000-0000-7000-8000-000000000017", colour: "Wine" } },
  { src: "/lookbook/sherwani.webp", title: "Sherwani with stole", alt: "Man in an ivory sherwani with a maroon stole", piece: { productId: "01940000-0000-7000-8000-000000000020", colour: "Ivory" } },
  { src: "/lookbook/lehenga.webp", title: "Embroidered lehenga", alt: "Woman in a rose embroidered lehenga with a net dupatta", piece: { productId: "01940000-0000-7000-8000-000000000019", colour: "Rose" } },
  { src: "/lookbook/nehru-jacket.webp", title: "Kurta and Nehru jacket", alt: "Man in a mustard kurta with a navy Nehru jacket", piece: { productId: "01940000-0000-7000-8000-000000000021", colour: "Mustard" } },
  { src: "/lookbook/anarkali.webp", title: "Teal anarkali", alt: "Woman in a teal anarkali with an embroidered dupatta", piece: { productId: "01940000-0000-7000-8000-000000000018", colour: "Teal" } },
];

export type Look = Picture & { product: Product | null };

/** Each picture with the product it shows, if that is on sale in that colour. */
export function indianLooks(products: Product[]): Look[] {
  return INDIAN_EDIT.map((p) => ({
    ...p,
    product: products.find((x) => x.id === p.piece.productId && x.colours.some((c) => c.name === p.piece.colour)) ?? null,
  }));
}
