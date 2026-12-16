-- Logistics CRM - Company Invoice Branding & Logo Support (Flyway V8)

ALTER TABLE company_settings ADD COLUMN company_phone VARCHAR(50);
ALTER TABLE company_settings ADD COLUMN company_email VARCHAR(150);
ALTER TABLE company_settings ADD COLUMN company_website VARCHAR(150);
ALTER TABLE company_settings ADD COLUMN tax_id VARCHAR(64);
ALTER TABLE company_settings ADD COLUMN invoice_notes VARCHAR(500);
ALTER TABLE company_settings ADD COLUMN logo_path VARCHAR(500);
