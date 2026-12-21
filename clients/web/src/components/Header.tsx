import Link from "next/link";
import { DEPARTMENTS } from "@/lib/catalog";
import { BagLink } from "./BagLink";
import { Icon } from "./Icon";

export function Header() {
  return (
    <>
      <div className="promo">Free delivery above ₹999 · Try on 2,000+ styles virtually · Pick up today from stores near you</div>
      <header className="header">
        <div className="container header__row">
          <Link href="/" className="logo">XpresEcom</Link>
          <nav className="nav" aria-label="Primary">
            {DEPARTMENTS.slice(0, 3).map((d) => <Link key={d} href={`/shop?department=${encodeURIComponent(d)}`}>{d}</Link>)}
            <Link href="/shop?category=Shoes">Footwear</Link>
            <Link href="/stylist">Stylist</Link>
            {DEPARTMENTS.slice(3).map((d) => <Link key={d} href={`/shop?department=${encodeURIComponent(d)}`}>{d}</Link>)}
          </nav>
          <form className="search" role="search" action="/shop">
            <Icon name="search" size={20} />
            <label className="visually-hidden" htmlFor="q">Search</label>
            <input id="q" name="q" type="search" placeholder="Search dresses, brands, styles" />
            <button type="button" className="icon-btn" aria-label="Search with a photo"><Icon name="camera" size={20} /></button>
          </form>
          <div className="header__actions">
            <span className="header__location">
              <Icon name="pin" size={18} color="var(--brand-primary)" /> Koramangala
            </span>
            <Link className="icon-btn" href="/account" aria-label="Account"><Icon name="user" size={22} /></Link>
            <Link className="icon-btn" href="/info/wishlist" aria-label="Wishlist"><Icon name="heart" size={22} /></Link>
            <BagLink />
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
        <span className="notice">Store locations are sample data until the Stores API</span>
        <nav aria-label="Footer">
          <Link href="/info/help">Help</Link><Link href="/info/returns">Returns</Link><Link href="/sell">Sell on XpresEcom</Link><Link href="/info/privacy">Privacy & try-on data</Link>
        </nav>
      </div>
    </footer>
  );
}
