CREATE TABLE catalog.products (
    id             UUID PRIMARY KEY,
    vendor_id      UUID,          -- identity user id of the listing vendor; NULL for platform sample products
    brand          VARCHAR(80)  NOT NULL,
    name           VARCHAR(120) NOT NULL,
    description    VARCHAR(2000),
    department     VARCHAR(20)  NOT NULL,
    category       VARCHAR(40)  NOT NULL,
    price          INTEGER      NOT NULL CHECK (price > 0),
    mrp            INTEGER      NOT NULL CHECK (mrp >= price),
    try_on_ready   BOOLEAN      NOT NULL DEFAULT false,
    rating_average DOUBLE PRECISION CHECK (rating_average BETWEEN 0 AND 5),
    rating_count   INTEGER      NOT NULL DEFAULT 0,
    status         VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ARCHIVED')),
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    version        BIGINT       NOT NULL DEFAULT 0
);
CREATE INDEX products_vendor_idx ON catalog.products (vendor_id);
CREATE INDEX products_active_idx ON catalog.products (created_at DESC) WHERE status = 'ACTIVE';

CREATE TABLE catalog.product_colours (
    product_id UUID        NOT NULL REFERENCES catalog.products (id) ON DELETE CASCADE,
    position   INTEGER     NOT NULL,
    name       VARCHAR(30) NOT NULL,
    hex        VARCHAR(7)  NOT NULL,
    PRIMARY KEY (product_id, position)
);

CREATE TABLE catalog.product_sizes (
    product_id UUID       NOT NULL REFERENCES catalog.products (id) ON DELETE CASCADE,
    position   INTEGER    NOT NULL,
    size       VARCHAR(4) NOT NULL CHECK (size IN ('XS', 'S', 'M', 'L', 'XL', 'XXL')),
    PRIMARY KEY (product_id, position)
);

-- The storefront's former fixture, now platform-owned sample listings.
INSERT INTO catalog.products (id, brand, name, description, department, category, price, mrp, try_on_ready, rating_average, rating_count, created_at) VALUES
 ('01940000-0000-7000-8000-000000000001', 'Zara Studio', 'Linen wrap midi dress', 'Breathable linen wrap with a tie waist and flutter sleeves.', 'Women', 'Dresses', 2399, 3999, true, 4.4, 1248, '2026-01-01T00:00:04Z'),
 ('01940000-0000-7000-8000-000000000002', 'W for Woman', 'Navy pleated midi', 'Knife-pleated midi skirt with an elasticated waist; office to evening.', 'Women', 'Workwear', 2799, 3499, true, 4.2, 386, '2026-01-01T00:00:03Z'),
 ('01940000-0000-7000-8000-000000000003', 'Libas', 'Block-print kurta set', 'Hand block-printed cotton kurta with matching straight pants.', 'Women', 'Ethnic wear', 1899, 2999, false, 4.5, 2210, '2026-01-01T00:00:02Z'),
 ('01940000-0000-7000-8000-000000000004', 'Vero Moda', 'Satin slip dress', 'Bias-cut satin slip with adjustable straps.', 'Women', 'Dresses', 2199, 3299, true, 4.1, 512, '2026-01-01T00:00:01Z');

INSERT INTO catalog.product_colours (product_id, position, name, hex) VALUES
 ('01940000-0000-7000-8000-000000000001', 0, 'Sage', '#A8B89E'), ('01940000-0000-7000-8000-000000000001', 1, 'Navy', '#293359'),
 ('01940000-0000-7000-8000-000000000001', 2, 'Wine', '#8C3345'), ('01940000-0000-7000-8000-000000000001', 3, 'Sand', '#DBCDB3'),
 ('01940000-0000-7000-8000-000000000002', 0, 'Navy', '#293359'), ('01940000-0000-7000-8000-000000000002', 1, 'Black', '#141414'),
 ('01940000-0000-7000-8000-000000000003', 0, 'Indigo', '#33457A'), ('01940000-0000-7000-8000-000000000003', 1, 'Rust', '#B2552F'),
 ('01940000-0000-7000-8000-000000000003', 2, 'Ivory', '#EFE7D6'),
 ('01940000-0000-7000-8000-000000000004', 0, 'Champagne', '#D9C3A0'), ('01940000-0000-7000-8000-000000000004', 1, 'Emerald', '#1F5C46');

INSERT INTO catalog.product_sizes (product_id, position, size)
SELECT p.id::uuid, s.pos - 1, s.size
FROM (VALUES ('01940000-0000-7000-8000-000000000001', 'XS,S,M,L,XL'),
             ('01940000-0000-7000-8000-000000000002', 'S,M,L,XL'),
             ('01940000-0000-7000-8000-000000000003', 'XS,S,M,L,XL,XXL'),
             ('01940000-0000-7000-8000-000000000004', 'XS,S,M,L')) AS p(id, sizes)
CROSS JOIN LATERAL unnest(string_to_array(p.sizes, ',')) WITH ORDINALITY AS s(size, pos);
