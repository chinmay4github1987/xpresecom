import type { Metadata } from "next";
import { OutfitStylist } from "@/components/OutfitStylist";

export const metadata: Metadata = { title: "AI outfit stylist" };

export default function StylistPage() {
  return (
    <div className="container section">
      <OutfitStylist />
    </div>
  );
}
