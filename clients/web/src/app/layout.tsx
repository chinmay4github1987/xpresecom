import type { Metadata } from "next";
import "@fontsource/playfair-display/600.css";
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@/styles/globals.css";
import { AssistantFab } from "@/components/Assistant";
import { Footer, Header } from "@/components/Header";

export const metadata: Metadata = {
  title: { default: "XpresEcom — fashion you can try on", template: "%s · XpresEcom" },
  description: "Discover fashion, try it on virtually, and pick it up from a store near you.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // Browser extensions (Grammarly, password managers…) add attributes to <html>/<body> before React
    // hydrates. This silences only those two elements' own attributes; mismatches deeper down still report.
    <html lang="en-IN" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <Header />
        <main>{children}</main>
        <Footer />
        <AssistantFab />
      </body>
    </html>
  );
}
