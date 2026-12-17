-- Logistics CRM - SAP TM Multidimensional Capacity, ADR/Reefer Compatibility & LTL Trips (Flyway V10)

-- 1. Drivers: multidimensional capacity and equipment/certification attributes
ALTER TABLE drivers ADD COLUMN max_volume_m3 DOUBLE PRECISION DEFAULT 82.0;
ALTER TABLE drivers ADD COLUMN max_pallet_count INTEGER DEFAULT 33;
ALTER TABLE drivers ADD COLUMN has_refrigeration BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE drivers ADD COLUMN adr_certified BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. LTL Consolidation Trips (Freight Orders)
CREATE TABLE trips (
    id BIGSERIAL PRIMARY KEY,
    company_id BIGINT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    trip_number VARCHAR(64) NOT NULL,
    title VARCHAR(255) NOT NULL,
    corridor_name VARCHAR(255),
    driver_id BIGINT REFERENCES drivers(id) ON DELETE SET NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'PLANNED',
    planned_departure_at TIMESTAMP,
    started_at TIMESTAMP,
    completed_at TIMESTAMP,
    allocation_method VARCHAR(50) NOT NULL DEFAULT 'BY_WEIGHT',
    trip_carrier_cost NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    trip_fuel_cost NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    trip_toll_and_other_cost NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    notes VARCHAR(1000),
    created_at TIMESTAMP,
    updated_at TIMESTAMP,
    created_by VARCHAR(255),
    updated_by VARCHAR(255),
    CONSTRAINT uk_trips_company_number UNIQUE (company_id, trip_number)
);

CREATE INDEX idx_trips_company_id ON trips(company_id);
CREATE INDEX idx_trips_status ON trips(status);
CREATE INDEX idx_trips_driver_id ON trips(driver_id);

-- 3. Shipments: multidimensional cargo attributes, ADR/Reefer/Food flags and Trip link
ALTER TABLE shipments ADD COLUMN volume_m3 DOUBLE PRECISION;
ALTER TABLE shipments ADD COLUMN pallet_count INTEGER;
ALTER TABLE shipments ADD COLUMN requires_refrigeration BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE shipments ADD COLUMN is_hazmat BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE shipments ADD COLUMN is_food_grade BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE shipments ADD COLUMN trip_id BIGINT REFERENCES trips(id) ON DELETE SET NULL;

CREATE INDEX idx_shipments_trip_id ON shipments(trip_id);
