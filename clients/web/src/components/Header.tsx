import Link from "next/link";
import { Icon } from "./Icon";

export function Header() {
  return (
    <>
      <div className="promo">Free delivery above ₹999 · Try on 2,000+ styles virtually · Pick up today from stores near you</div>
      <header className="header">
        <div className="container header__row">
          <Link href="/" className="logo">XpresEcom</Link>
          <nav className="nav" aria-label="Primary">
            {["Women", "Men", "Kids", "Beauty", "Home", "Studio"].map((l) => <Link key={l} href="/">{l}</Link>)}
          </nav>
          <form className="search" role="search" action="/">
            <Icon name="search" size={20} />
            <label className="visually-hidden" htmlFor="q">Search</label>
            <input id="q" name="q" placeholder="Search dresses, brands, styles" />
            <button type="button" className="icon-btn" aria-label="Search with a photo"><Icon name="camera" size={20} /></button>
          </form>
          <div className="header__actions">
            <span className="header__location">
              <Icon name="pin" size={18} color="var(--brand-primary)" /> Koramangala
            </span>
            <Link className="icon-btn" href="/login" aria-label="Account"><Icon name="user" size={22} /></Link>
            <button type="button" className="icon-btn" aria-label="Wishlist"><Icon name="heart" size={22} /></button>
            <button type="button" className="icon-btn" aria-label="Bag"><Icon name="bag" size={22} /></button>
          </div>
        </div>
      </header>
    </>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="container footer__row">
        <span>© 2026 XpresEcom</span>
        <span className="notice">Sample catalog: live Catalog API arrives in Phase 2</span>
        <nav aria-label="Footer">
          <Link href="/">Help</Link><Link href="/">Returns</Link><Link href="/">Sell on XpresEcom</Link><Link href="/">Privacy & try-on data</Link>
        </nav>
      </div>
    </footer>
  );
}

export function AssistantFab() {
  return (
    <button type="button" className="fab" aria-label="Ask Xpres, the AI shopping assistant">
      <Icon name="sparkles" size={20} /> Ask Xpres
    </button>
  );
}
