-- Logistics CRM - Driver Live GPS Location Tracking (Flyway V7)

ALTER TABLE drivers ADD COLUMN current_latitude DOUBLE PRECISION;
ALTER TABLE drivers ADD COLUMN current_longitude DOUBLE PRECISION;
ALTER TABLE drivers ADD COLUMN current_speed_kmh DOUBLE PRECISION;
ALTER TABLE drivers ADD COLUMN last_location_updated_at TIMESTAMP;
