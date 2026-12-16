-- Logistics CRM - Staff User Active Flag (Flyway V4)

ALTER TABLE users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE;
