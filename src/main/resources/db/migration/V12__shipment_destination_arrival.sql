-- Logistics CRM - Telematics Destination Arrival Timestamp (Flyway V12)

ALTER TABLE shipments ADD COLUMN arrived_at_destination_at TIMESTAMP;
