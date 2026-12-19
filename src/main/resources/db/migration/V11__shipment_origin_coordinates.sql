-- Logistics CRM - Point-to-Point Origin Pickup Coordinates (Flyway V11)

ALTER TABLE shipments ADD COLUMN origin_latitude DOUBLE PRECISION;
ALTER TABLE shipments ADD COLUMN origin_longitude DOUBLE PRECISION;

ALTER TABLE sales_quotes ADD COLUMN origin_latitude DOUBLE PRECISION;
ALTER TABLE sales_quotes ADD COLUMN origin_longitude DOUBLE PRECISION;
