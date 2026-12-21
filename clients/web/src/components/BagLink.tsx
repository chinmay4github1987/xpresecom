"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CART_EVENT, getCart } from "@/lib/api/cart";
import { readSession, withAccessToken } from "@/lib/session";
import { Icon } from "./Icon";

/** Header bag icon with the number of items, kept current by cart announcements. */
export function BagLink() {
  const [count, setCount] = useState(0);

  useEffect(() => {
    const onChange = (e: Event) => setCount((e as CustomEvent<number>).detail);
    window.addEventListener(CART_EVENT, onChange);
    if (readSession()) {
      withAccessToken((token) => getCart(token))
        .then((bag) => bag && setCount(bag.itemCount))
        .catch(() => undefined); // the badge is a nicety; the bag page reports errors
    }
    return () => window.removeEventListener(CART_EVENT, onChange);
  }, []);

  return (
    <Link className="icon-btn bag-link" href="/bag" aria-label={count ? `Bag, ${count} ${count === 1 ? "item" : "items"}` : "Bag"}>
      <Icon name="bag" size={22} />
      {count ? <span className="bag-link__count" aria-hidden="true">{count > 99 ? "99+" : count}</span> : null}
    </Link>
  );
}
