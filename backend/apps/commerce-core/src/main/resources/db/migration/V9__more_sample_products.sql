-- Kids' age sizes and UK shoe sizes join the clothing run (kept in step with CatalogTaxonomy.SIZES).
ALTER TABLE catalog.product_sizes DROP CONSTRAINT product_sizes_size_check;
ALTER TABLE catalog.product_sizes ADD CONSTRAINT product_sizes_size_check CHECK (size IN (
    'XS', 'S', 'M', 'L', 'XL', 'XXL',
    '2Y', '4Y', '6Y', '8Y', '10Y', '12Y',
    'UK3', 'UK4', 'UK5', 'UK6', 'UK7', 'UK8', 'UK9', 'UK10', 'UK11'));

-- Sample products for the Men, Kids and Footwear bays of the store. Brand names are invented.
INSERT INTO catalog.products (id, brand, name, description, department, category, price, mrp, try_on_ready, rating_average, rating_count, created_at) VALUES
('01940000-0000-7000-8000-000000000005', 'Northbound', 'Oxford cotton shirt', 'Breathable oxford weave with a button-down collar. Shown with chinos.', 'Men', 'Casual wear', 1899, 2799, TRUE, 4.3, 812, now() - interval '9 days'),
('01940000-0000-7000-8000-000000000006', 'Rangrez Men', 'Cotton kurta with churidar', 'Mandarin collar, gold-tone buttons and a matching churidar.', 'Men', 'Ethnic wear', 1599, 2499, TRUE, 4.5, 1340, now() - interval '8 days'),
('01940000-0000-7000-8000-000000000007', 'Halden', 'Tailored linen blazer', 'Half-lined Irish linen with notch lapels and two buttons.', 'Men', 'Coats & jackets', 4999, 7999, TRUE, 4.6, 402, now() - interval '7 days'),
('01940000-0000-7000-8000-000000000008', 'Northbound', 'Merino crew-neck sweater', 'Fine-gauge merino wool, ribbed cuffs and hem.', 'Men', 'Knitwear', 2299, 3299, TRUE, 4.4, 655, now() - interval '6 days'),
('01940000-0000-7000-8000-000000000009', 'Kite & Co', 'Floral party frock', 'Puff sleeves, Peter Pan collar and a twirly gathered skirt.', 'Kids', 'Dresses', 999, 1499, TRUE, 4.7, 980, now() - interval '5 days'),
('01940000-0000-7000-8000-000000000010', 'Kite & Co', 'Denim dungaree set', 'Soft washed denim dungarees with a striped tee.', 'Kids', 'Casual wear', 1199, 1699, TRUE, 4.5, 512, now() - interval '5 days'),
('01940000-0000-7000-8000-000000000011', 'Kite & Co', 'Kids kurta pyjama set', 'Festive kurta with woven buttis and a cotton pyjama.', 'Kids', 'Ethnic wear', 899, 1299, TRUE, 4.6, 744, now() - interval '4 days'),
('01940000-0000-7000-8000-000000000012', 'Stride Lab', 'Everyday leather sneakers', 'Full-grain leather upper, cushioned insole, cupsole grip.', 'Men', 'Shoes', 2999, 4499, TRUE, 4.4, 2210, now() - interval '3 days'),
('01940000-0000-7000-8000-000000000013', 'Mojari House', 'Embroidered juttis', 'Hand-embroidered leather juttis with a padded footbed.', 'Women', 'Shoes', 1299, 1999, TRUE, 4.5, 1680, now() - interval '3 days'),
('01940000-0000-7000-8000-000000000014', 'Halden', 'Penny loafers', 'Burnished leather, moc-toe stitching and a stacked heel.', 'Men', 'Shoes', 3499, 4999, TRUE, 4.6, 590, now() - interval '2 days'),
('01940000-0000-7000-8000-000000000015', 'Stride Lab', 'Block-heel sandals', 'A 6 cm block heel with an adjustable ankle strap.', 'Women', 'Shoes', 1999, 2999, TRUE, 4.3, 870, now() - interval '2 days'),
('01940000-0000-7000-8000-000000000016', 'Kite & Co', 'Light-up kids sneakers', 'Velcro straps and a sole that lights up with every step.', 'Kids', 'Shoes', 1499, 1999, TRUE, 4.8, 1120, now() - interval '1 day');

INSERT INTO catalog.product_colours (product_id, position, name, hex) VALUES
('01940000-0000-7000-8000-000000000005', 0, 'Sky', '#8FB3D9'), ('01940000-0000-7000-8000-000000000005', 1, 'White', '#F2F2EE'), ('01940000-0000-7000-8000-000000000005', 2, 'Olive', '#6B7348'),
('01940000-0000-7000-8000-000000000006', 0, 'Ivory', '#EFE7D6'), ('01940000-0000-7000-8000-000000000006', 1, 'Maroon', '#7A2433'), ('01940000-0000-7000-8000-000000000006', 2, 'Teal', '#2F6F73'),
('01940000-0000-7000-8000-000000000007', 0, 'Navy', '#293359'), ('01940000-0000-7000-8000-000000000007', 1, 'Beige', '#CBB797'),
('01940000-0000-7000-8000-000000000008', 0, 'Charcoal', '#3B3D42'), ('01940000-0000-7000-8000-000000000008', 1, 'Camel', '#B98B5E'), ('01940000-0000-7000-8000-000000000008', 2, 'Forest', '#2E4A3A'),
('01940000-0000-7000-8000-000000000009', 0, 'Blush', '#F2B8C6'), ('01940000-0000-7000-8000-000000000009', 1, 'Lilac', '#C3B1E1'),
('01940000-0000-7000-8000-000000000010', 0, 'Denim', '#4A6FA5'), ('01940000-0000-7000-8000-000000000010', 1, 'Olive', '#6B7348'),
('01940000-0000-7000-8000-000000000011', 0, 'Saffron', '#E39B2D'), ('01940000-0000-7000-8000-000000000011', 1, 'Mint', '#A8D5BA'),
('01940000-0000-7000-8000-000000000012', 0, 'White', '#F2F2EE'), ('01940000-0000-7000-8000-000000000012', 1, 'Black', '#1E1E22'),
('01940000-0000-7000-8000-000000000013', 0, 'Gold', '#C9A548'), ('01940000-0000-7000-8000-000000000013', 1, 'Red', '#A8323E'),
('01940000-0000-7000-8000-000000000014', 0, 'Tan', '#9A5B34'), ('01940000-0000-7000-8000-000000000014', 1, 'Black', '#1E1E22'),
('01940000-0000-7000-8000-000000000015', 0, 'Nude', '#D8B79E'), ('01940000-0000-7000-8000-000000000015', 1, 'Black', '#1E1E22'),
('01940000-0000-7000-8000-000000000016', 0, 'Blue', '#4A78C2'), ('01940000-0000-7000-8000-000000000016', 1, 'Pink', '#E58FB0');

INSERT INTO catalog.product_sizes (product_id, position, size)
SELECT p.id::uuid, s.pos - 1, s.size
FROM (VALUES ('01940000-0000-7000-8000-000000000005', 'S,M,L,XL,XXL'),
             ('01940000-0000-7000-8000-000000000006', 'S,M,L,XL,XXL'),
             ('01940000-0000-7000-8000-000000000007', 'M,L,XL,XXL'),
             ('01940000-0000-7000-8000-000000000008', 'S,M,L,XL'),
             ('01940000-0000-7000-8000-000000000009', '2Y,4Y,6Y,8Y'),
             ('01940000-0000-7000-8000-000000000010', '2Y,4Y,6Y,8Y,10Y'),
             ('01940000-0000-7000-8000-000000000011', '2Y,4Y,6Y,8Y,10Y,12Y'),
             ('01940000-0000-7000-8000-000000000012', 'UK6,UK7,UK8,UK9,UK10,UK11'),
             ('01940000-0000-7000-8000-000000000013', 'UK3,UK4,UK5,UK6,UK7,UK8'),
             ('01940000-0000-7000-8000-000000000014', 'UK6,UK7,UK8,UK9,UK10,UK11'),
             ('01940000-0000-7000-8000-000000000015', 'UK3,UK4,UK5,UK6,UK7,UK8'),
             ('01940000-0000-7000-8000-000000000016', '4Y,6Y,8Y,10Y')) AS p(id, sizes)
CROSS JOIN LATERAL unnest(string_to_array(p.sizes, ',')) WITH ORDINALITY AS s(size, pos);

-- Every sample product can be tried on in the store.
UPDATE catalog.products SET try_on_ready = TRUE WHERE id::text LIKE '01940000-0000-7000-8000-%';
