-- Logistics CRM - Company Settings (Warehouse & Dynamic Tariffs) + Shipment International Fee (Flyway V5)

CREATE TABLE company_settings (
    id BIGSERIAL PRIMARY KEY,
    company_id BIGINT NOT NULL UNIQUE REFERENCES companies(id) ON DELETE CASCADE,
    warehouse_name VARCHAR(255) NOT NULL,
    warehouse_latitude DOUBLE PRECISION NOT NULL,
    warehouse_longitude DOUBLE PRECISION NOT NULL,
    domestic_tariff_per_km NUMERIC(12, 2) NOT NULL,
    international_tariff_per_km NUMERIC(12, 2) NOT NULL,
    international_fixed_fee NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    fuel_surcharge_rate NUMERIC(6, 4) NOT NULL,
    minimum_charge NUMERIC(12, 2) NOT NULL,
    road_factor NUMERIC(6, 2) NOT NULL,
    currency VARCHAR(3) NOT NULL,
    timezone VARCHAR(64) NOT NULL,
    created_at TIMESTAMP,
    updated_at TIMESTAMP,
    created_by VARCHAR(255),
    updated_by VARCHAR(255)
);

CREATE INDEX idx_company_settings_company_id ON company_settings(company_id);

ALTER TABLE shipments ADD COLUMN international_fee NUMERIC(12, 2) NOT NULL DEFAULT 0.00;
