import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import InfoPage from "@/app/info/[slug]/page";

it("tells shoppers when a photo leaves their device, and where it goes", async () => {
  render(await InfoPage({ params: Promise.resolve({ slug: "privacy" }) }));
  expect(screen.getByText(/only runs if you agree first.*FASHN/)).toBeInTheDocument();
});
