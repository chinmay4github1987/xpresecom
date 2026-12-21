import type { Metadata } from "next";
import { BagView } from "@/components/BagView";

export const metadata: Metadata = { title: "Your bag" };

export default function BagPage() {
  return (
    <div className="container section">
      <h1 className="display-l">Your bag</h1>
      <BagView />
    </div>
  );
}
