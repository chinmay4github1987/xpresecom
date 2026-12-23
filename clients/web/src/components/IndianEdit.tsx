import Image from "next/image";
import Link from "next/link";
import { formatInr, type Product } from "@/lib/catalog";
import { indianLooks } from "@/lib/indianEdit";

/** Indian wear on models. Each opens its product; one no longer on sale has no price or link. */
export function IndianEdit({ products }: { products: Product[] }) {
  return (
    <section className="section" aria-labelledby="indian-edit">
      <div className="looks">
        <div className="looks__intro">
          <span className="overline">Festive &amp; everyday</span>
          <h2 id="indian-edit" className="display-l">The Indian edit</h2>
          <p className="muted">Sarees, lehengas, sherwanis and kurtas, for the big day and every day.</p>
          <Link className="btn btn--primary" href={`/shop?category=${encodeURIComponent("Ethnic wear")}`}>Shop ethnic wear</Link>
          <p className="muted looks__note">Models are AI-generated.</p>
        </div>
        {indianLooks(products).map(({ product, piece, src, alt, title }) => {
          const body = (
            <>
              <Image src={src} alt={alt} width={1088} height={1456} sizes="(max-width: 899px) 100vw, 300px" />
              <span className="look__text">
                <strong>{title}</strong>
                <span>{product ? `${piece.colour} · ${formatInr(product.price)}` : "Style inspiration"}</span>
              </span>
            </>
          );
          return product
            ? <Link key={src} className="look" href={`/products/${product.id}`}>{body}</Link>
            : <div key={src} className="look">{body}</div>;
        })}
      </div>
    </section>
  );
}
