-- Logistics CRM - Proof of Delivery (POD), Customs Number & Customer Portal (Flyway V3)

ALTER TABLE customers ADD COLUMN user_id BIGINT UNIQUE REFERENCES users(id);

ALTER TABLE shipments ADD COLUMN delivered_at TIMESTAMP;
ALTER TABLE shipments ADD COLUMN receiver_name VARCHAR(255);
ALTER TABLE shipments ADD COLUMN delivery_note VARCHAR(500);
ALTER TABLE shipments ADD COLUMN delivery_photo_url VARCHAR(500);
ALTER TABLE shipments ADD COLUMN customs_declaration_number VARCHAR(255);
