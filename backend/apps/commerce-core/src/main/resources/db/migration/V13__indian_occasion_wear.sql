-- Indian occasion wear. Brand names are invented. MRP equals price: there is no earlier price to discount from.
-- Not ready for try-on: their photos show a model, and try-on needs the garment alone on a clear background.
INSERT INTO catalog.products (id, brand, name, description, department, category, price, mrp, try_on_ready, created_at) VALUES
('01940000-0000-7000-8000-000000000017', 'Meher Studio', 'Zari border silk saree', 'Wine silk saree with a gold zari border and tasselled pallu. Comes with a stitched blouse; the size is the blouse size.', 'Women', 'Ethnic wear', 6999, 6999, FALSE, now()),
('01940000-0000-7000-8000-000000000018', 'Chhaap', 'Embroidered anarkali set', 'Floor-length teal anarkali with an embroidered yoke and hem, churidar and net dupatta.', 'Women', 'Ethnic wear', 4499, 4499, FALSE, now() - interval '1 minute'),
('01940000-0000-7000-8000-000000000019', 'Meher Studio', 'Embroidered lehenga set', 'Rose lehenga and long blouse with gold embroidery, and a scalloped net dupatta.', 'Women', 'Ethnic wear', 12999, 12999, FALSE, now() - interval '2 minutes'),
('01940000-0000-7000-8000-000000000020', 'Rangrez Men', 'Sherwani with stole', 'Ivory textured sherwani with embroidered collar and cuffs, churidar and a maroon stole.', 'Men', 'Ethnic wear', 9999, 9999, FALSE, now() - interval '3 minutes'),
('01940000-0000-7000-8000-000000000021', 'Rangrez Men', 'Kurta and Nehru jacket set', 'Mustard kurta with a navy Nehru jacket and white trousers.', 'Men', 'Ethnic wear', 3999, 3999, FALSE, now() - interval '4 minutes');

INSERT INTO catalog.product_colours (product_id, position, name, hex) VALUES
('01940000-0000-7000-8000-000000000017', 0, 'Wine', '#4A1F2E'),
('01940000-0000-7000-8000-000000000018', 0, 'Teal', '#14707C'),
('01940000-0000-7000-8000-000000000019', 0, 'Rose', '#C96F78'),
('01940000-0000-7000-8000-000000000020', 0, 'Ivory', '#E3D8C3'),
('01940000-0000-7000-8000-000000000021', 0, 'Mustard', '#C98A2B');

INSERT INTO catalog.product_sizes (product_id, position, size)
SELECT p.id::uuid, s.pos - 1, s.size
FROM (VALUES ('01940000-0000-7000-8000-000000000017', 'XS,S,M,L,XL,XXL'),
             ('01940000-0000-7000-8000-000000000018', 'XS,S,M,L,XL,XXL'),
             ('01940000-0000-7000-8000-000000000019', 'XS,S,M,L,XL'),
             ('01940000-0000-7000-8000-000000000020', 'S,M,L,XL,XXL'),
             ('01940000-0000-7000-8000-000000000021', 'S,M,L,XL,XXL')) AS p(id, sizes)
CROSS JOIN LATERAL unnest(string_to_array(p.sizes, ',')) WITH ORDINALITY AS s(size, pos);
