-- Logistics CRM - Multi-day Delay Flag & AETR Tachograph Sessions (Flyway V6)

ALTER TABLE shipments ADD COLUMN is_late BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE tachograph_sessions (
    id BIGSERIAL PRIMARY KEY,
    driver_id BIGINT NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
    company_id BIGINT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    session_type VARCHAR(32) NOT NULL,
    started_at TIMESTAMP NOT NULL,
    ended_at TIMESTAMP
);

CREATE INDEX idx_tacho_driver_id ON tachograph_sessions(driver_id);
CREATE INDEX idx_tacho_company_id ON tachograph_sessions(company_id);
CREATE INDEX idx_tacho_started_at ON tachograph_sessions(started_at);
