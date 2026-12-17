-- Logistics CRM - Sales Pipeline CRM, Shipment Profitability & Demurrage (Flyway V9)

-- 1. CompanySettings: default demurrage rules
ALTER TABLE company_settings ADD COLUMN default_free_waiting_minutes INTEGER NOT NULL DEFAULT 120;
ALTER TABLE company_settings ADD COLUMN default_detention_rate_per_hour NUMERIC(10, 2) NOT NULL DEFAULT 25.00;

-- 2. Shipments: internal costs (profitability) and demurrage / waiting tracking
ALTER TABLE shipments ADD COLUMN carrier_cost NUMERIC(12, 2) NOT NULL DEFAULT 0.00;
ALTER TABLE shipments ADD COLUMN actual_fuel_cost NUMERIC(12, 2) NOT NULL DEFAULT 0.00;
ALTER TABLE shipments ADD COLUMN toll_and_other_cost NUMERIC(12, 2) NOT NULL DEFAULT 0.00;

ALTER TABLE shipments ADD COLUMN waiting_started_at TIMESTAMP;
ALTER TABLE shipments ADD COLUMN waiting_ended_at TIMESTAMP;
ALTER TABLE shipments ADD COLUMN free_waiting_minutes INTEGER;
ALTER TABLE shipments ADD COLUMN detention_rate_per_hour NUMERIC(10, 2);
ALTER TABLE shipments ADD COLUMN detention_fee NUMERIC(12, 2) NOT NULL DEFAULT 0.00;

-- 3. Sales Pipeline Quotes table
CREATE TABLE sales_quotes (
    id BIGSERIAL PRIMARY KEY,
    company_id BIGINT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    quote_number VARCHAR(64) NOT NULL,
    customer_id BIGINT REFERENCES customers(id) ON DELETE SET NULL,
    prospect_company_name VARCHAR(255),
    prospect_contact_name VARCHAR(255),
    prospect_phone VARCHAR(64),
    prospect_email VARCHAR(255),
    origin VARCHAR(255) NOT NULL,
    destination VARCHAR(255) NOT NULL,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    weight DOUBLE PRECISION NOT NULL,
    is_international BOOLEAN NOT NULL DEFAULT FALSE,
    priority VARCHAR(50) NOT NULL DEFAULT 'NORMAL',
    estimated_revenue NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    estimated_cost NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    win_probability INTEGER NOT NULL DEFAULT 15,
    stage VARCHAR(50) NOT NULL DEFAULT 'NEW_INQUIRY',
    stage_updated_at TIMESTAMP NOT NULL,
    expected_close_date DATE,
    notes VARCHAR(1000),
    lost_reason VARCHAR(500),
    converted_shipment_id BIGINT,
    created_at TIMESTAMP,
    updated_at TIMESTAMP,
    created_by VARCHAR(255),
    updated_by VARCHAR(255),
    CONSTRAINT uk_sales_quotes_company_number UNIQUE (company_id, quote_number)
);

CREATE INDEX idx_sales_quotes_company_id ON sales_quotes(company_id);
CREATE INDEX idx_sales_quotes_stage ON sales_quotes(stage);
CREATE INDEX idx_sales_quotes_customer_id ON sales_quotes(customer_id);
