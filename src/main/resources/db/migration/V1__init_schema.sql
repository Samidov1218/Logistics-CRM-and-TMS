-- Logistics CRM - PostgreSQL Initial Schema (Flyway V1)

CREATE TABLE companies (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL UNIQUE,
    tax_number VARCHAR(255) NOT NULL UNIQUE,
    address VARCHAR(255),
    contact_email VARCHAR(255),
    contact_phone VARCHAR(255),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP,
    updated_at TIMESTAMP,
    created_by VARCHAR(255),
    updated_by VARCHAR(255)
);

CREATE TABLE users (
    id BIGSERIAL PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(50),
    company_id BIGINT REFERENCES companies(id),
    created_at TIMESTAMP,
    updated_at TIMESTAMP,
    created_by VARCHAR(255),
    updated_by VARCHAR(255)
);

CREATE INDEX idx_users_company_id ON users(company_id);

CREATE TABLE customers (
    id BIGSERIAL PRIMARY KEY,
    company_id BIGINT REFERENCES companies(id),
    company_name VARCHAR(255) NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    phone VARCHAR(255),
    email VARCHAR(255) NOT NULL,
    address VARCHAR(255),
    created_at TIMESTAMP,
    updated_at TIMESTAMP,
    created_by VARCHAR(255),
    updated_by VARCHAR(255)
);

CREATE INDEX idx_customers_company_id ON customers(company_id);

CREATE TABLE drivers (
    id BIGSERIAL PRIMARY KEY,
    first_name VARCHAR(255) NOT NULL,
    last_name VARCHAR(255) NOT NULL,
    phone VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL,
    vehicle_plate VARCHAR(255) NOT NULL,
    max_capacity DOUBLE PRECISION,
    shift_start TIME,
    shift_end TIME,
    is_resting BOOLEAN DEFAULT FALSE,
    company_id BIGINT REFERENCES companies(id),
    user_id BIGINT UNIQUE REFERENCES users(id),
    created_at TIMESTAMP,
    updated_at TIMESTAMP,
    created_by VARCHAR(255),
    updated_by VARCHAR(255),
    CONSTRAINT uk_drivers_company_email UNIQUE (company_id, email),
    CONSTRAINT uk_drivers_company_plate UNIQUE (company_id, vehicle_plate)
);

CREATE INDEX idx_drivers_company_id ON drivers(company_id);
CREATE INDEX idx_drivers_email ON drivers(email);

CREATE TABLE shipments (
    id BIGSERIAL PRIMARY KEY,
    is_international BOOLEAN DEFAULT FALSE,
    tracking_number VARCHAR(255) NOT NULL,
    origin VARCHAR(255) NOT NULL,
    destination VARCHAR(255) NOT NULL,
    distance_km DOUBLE PRECISION,
    freight_cost NUMERIC(12, 2),
    currency VARCHAR(3),
    fuel_surcharge NUMERIC(12, 2),
    status VARCHAR(50) NOT NULL,
    weight DOUBLE PRECISION NOT NULL,
    customer_id BIGINT NOT NULL REFERENCES customers(id),
    driver_id BIGINT REFERENCES drivers(id),
    company_id BIGINT REFERENCES companies(id),
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    scheduled_at TIMESTAMP,
    time_window_start TIME,
    time_window_end TIME,
    priority VARCHAR(50),
    previous_status VARCHAR(50),
    type VARCHAR(50),
    created_at TIMESTAMP,
    updated_at TIMESTAMP,
    created_by VARCHAR(255),
    updated_by VARCHAR(255),
    CONSTRAINT uk_shipments_company_tracking UNIQUE (company_id, tracking_number)
);

CREATE INDEX idx_shipments_company_id ON shipments(company_id);
CREATE INDEX idx_shipments_status ON shipments(status);
CREATE INDEX idx_shipments_driver_id ON shipments(driver_id);
CREATE INDEX idx_shipments_customer_id ON shipments(customer_id);
CREATE INDEX idx_shipments_tracking_number ON shipments(tracking_number);

CREATE TABLE shipment_history (
    id BIGSERIAL PRIMARY KEY,
    status VARCHAR(50) NOT NULL,
    description VARCHAR(255),
    timestamp TIMESTAMP NOT NULL,
    shipment_id BIGINT NOT NULL REFERENCES shipments(id)
);

CREATE INDEX idx_shipment_history_shipment_id ON shipment_history(shipment_id);
