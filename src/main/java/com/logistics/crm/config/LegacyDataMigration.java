package com.logistics.crm.config;

import com.logistics.crm.entity.Company;
import com.logistics.crm.repository.CompanyRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Component
@Profile("!prod & !postgres")
@RequiredArgsConstructor
public class LegacyDataMigration implements CommandLineRunner {

    private final JdbcTemplate jdbcTemplate;
    private final CompanyRepository companyRepository;

    @Override
    @Transactional
    public void run(String... args) {
        ensureSchemaColumns();
        migrateOrphanedCompanyRecords();
        normalizeShipmentPriorities();
        linkExistingDriversToUsers();
    }

    private void ensureSchemaColumns() {
        if (!hasColumn("drivers", "user_id")) {
            jdbcTemplate.execute("ALTER TABLE drivers ADD COLUMN user_id BIGINT");
            jdbcTemplate.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_drivers_user_id ON drivers(user_id)");
            log.info("SQLite miqrasiyası: drivers cədvəlinə user_id sütunu və unikal indeks əlavə edildi.");
        }
        if (!hasColumn("drivers", "current_latitude")) {
            jdbcTemplate.execute("ALTER TABLE drivers ADD COLUMN current_latitude DOUBLE PRECISION");
            log.info("SQLite miqrasiyası: drivers cədvəlinə current_latitude sütunu əlavə edildi.");
        }
        if (!hasColumn("drivers", "current_longitude")) {
            jdbcTemplate.execute("ALTER TABLE drivers ADD COLUMN current_longitude DOUBLE PRECISION");
            log.info("SQLite miqrasiyası: drivers cədvəlinə current_longitude sütunu əlavə edildi.");
        }
        if (!hasColumn("drivers", "current_speed_kmh")) {
            jdbcTemplate.execute("ALTER TABLE drivers ADD COLUMN current_speed_kmh DOUBLE PRECISION");
            log.info("SQLite miqrasiyası: drivers cədvəlinə current_speed_kmh sütunu əlavə edildi.");
        }
        if (!hasColumn("drivers", "last_location_updated_at")) {
            jdbcTemplate.execute("ALTER TABLE drivers ADD COLUMN last_location_updated_at TIMESTAMP");
            log.info("SQLite miqrasiyası: drivers cədvəlinə last_location_updated_at sütunu əlavə edildi.");
        }
        if (!hasColumn("customers", "user_id")) {
            jdbcTemplate.execute("ALTER TABLE customers ADD COLUMN user_id BIGINT");
            jdbcTemplate.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_user_id ON customers(user_id)");
            log.info("SQLite miqrasiyası: customers cədvəlinə user_id sütunu və unikal indeks əlavə edildi.");
        }
        if (!hasColumn("shipments", "previous_status")) {
            jdbcTemplate.execute("ALTER TABLE shipments ADD COLUMN previous_status VARCHAR(255)");
            log.info("SQLite miqrasiyası: shipments cədvəlinə previous_status sütunu əlavə edildi.");
        }
        if (!hasColumn("shipments", "international_fee")) {
            jdbcTemplate.execute("ALTER TABLE shipments ADD COLUMN international_fee NUMERIC(12, 2) DEFAULT 0.00");
            log.info("SQLite miqrasiyası: shipments cədvəlinə international_fee sütunu əlavə edildi.");
        } else {
            jdbcTemplate.update("UPDATE shipments SET international_fee = 0.00 WHERE international_fee IS NULL");
        }
        if (!hasColumn("shipments", "is_late")) {
            jdbcTemplate.execute("ALTER TABLE shipments ADD COLUMN is_late BOOLEAN DEFAULT 0");
            log.info("SQLite miqrasiyası: shipments cədvəlinə is_late sütunu əlavə edildi.");
        } else {
            jdbcTemplate.update("UPDATE shipments SET is_late = 0 WHERE is_late IS NULL");
        }
        if (!hasColumn("users", "is_active")) {
            jdbcTemplate.execute("ALTER TABLE users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT 1");
            log.info("SQLite miqrasiyası: users cədvəlinə is_active sütunu əlavə edildi.");
        } else {
            jdbcTemplate.update("UPDATE users SET is_active = 1 WHERE is_active IS NULL");
        }
        if (!hasColumn("company_settings", "company_phone")) {
            jdbcTemplate.execute("ALTER TABLE company_settings ADD COLUMN company_phone VARCHAR(50)");
            log.info("SQLite miqrasiyası: company_settings cədvəlinə company_phone sütunu əlavə edildi.");
        }
        if (!hasColumn("company_settings", "company_email")) {
            jdbcTemplate.execute("ALTER TABLE company_settings ADD COLUMN company_email VARCHAR(150)");
            log.info("SQLite miqrasiyası: company_settings cədvəlinə company_email sütunu əlavə edildi.");
        }
        if (!hasColumn("company_settings", "company_website")) {
            jdbcTemplate.execute("ALTER TABLE company_settings ADD COLUMN company_website VARCHAR(150)");
            log.info("SQLite miqrasiyası: company_settings cədvəlinə company_website sütunu əlavə edildi.");
        }
        if (!hasColumn("company_settings", "tax_id")) {
            jdbcTemplate.execute("ALTER TABLE company_settings ADD COLUMN tax_id VARCHAR(64)");
            log.info("SQLite miqrasiyası: company_settings cədvəlinə tax_id sütunu əlavə edildi.");
        }
        if (!hasColumn("company_settings", "invoice_notes")) {
            jdbcTemplate.execute("ALTER TABLE company_settings ADD COLUMN invoice_notes VARCHAR(500)");
            log.info("SQLite miqrasiyası: company_settings cədvəlinə invoice_notes sütunu əlavə edildi.");
        }
        if (!hasColumn("company_settings", "logo_path")) {
            jdbcTemplate.execute("ALTER TABLE company_settings ADD COLUMN logo_path VARCHAR(500)");
            log.info("SQLite miqrasiyası: company_settings cədvəlinə logo_path sütunu əlavə edildi.");
        }
        if (!hasColumn("company_settings", "default_free_waiting_minutes")) {
            jdbcTemplate.execute("ALTER TABLE company_settings ADD COLUMN default_free_waiting_minutes INTEGER NOT NULL DEFAULT 120");
            log.info("SQLite miqrasiyası: company_settings cədvəlinə default_free_waiting_minutes sütunu əlavə edildi.");
        } else {
            jdbcTemplate.update("UPDATE company_settings SET default_free_waiting_minutes = 120 WHERE default_free_waiting_minutes IS NULL");
        }
        if (!hasColumn("company_settings", "default_detention_rate_per_hour")) {
            jdbcTemplate.execute("ALTER TABLE company_settings ADD COLUMN default_detention_rate_per_hour NUMERIC(10, 2) NOT NULL DEFAULT 25.00");
            log.info("SQLite miqrasiyası: company_settings cədvəlinə default_detention_rate_per_hour sütunu əlavə edildi.");
        } else {
            jdbcTemplate.update("UPDATE company_settings SET default_detention_rate_per_hour = 25.00 WHERE default_detention_rate_per_hour IS NULL");
        }
        if (!hasColumn("shipments", "carrier_cost")) {
            jdbcTemplate.execute("ALTER TABLE shipments ADD COLUMN carrier_cost NUMERIC(12, 2) NOT NULL DEFAULT 0.00");
            log.info("SQLite miqrasiyası: shipments cədvəlinə carrier_cost sütunu əlavə edildi.");
        } else {
            jdbcTemplate.update("UPDATE shipments SET carrier_cost = 0.00 WHERE carrier_cost IS NULL");
        }
        if (!hasColumn("shipments", "actual_fuel_cost")) {
            jdbcTemplate.execute("ALTER TABLE shipments ADD COLUMN actual_fuel_cost NUMERIC(12, 2) NOT NULL DEFAULT 0.00");
            log.info("SQLite miqrasiyası: shipments cədvəlinə actual_fuel_cost sütunu əlavə edildi.");
        } else {
            jdbcTemplate.update("UPDATE shipments SET actual_fuel_cost = 0.00 WHERE actual_fuel_cost IS NULL");
        }
        if (!hasColumn("shipments", "toll_and_other_cost")) {
            jdbcTemplate.execute("ALTER TABLE shipments ADD COLUMN toll_and_other_cost NUMERIC(12, 2) NOT NULL DEFAULT 0.00");
            log.info("SQLite miqrasiyası: shipments cədvəlinə toll_and_other_cost sütunu əlavə edildi.");
        } else {
            jdbcTemplate.update("UPDATE shipments SET toll_and_other_cost = 0.00 WHERE toll_and_other_cost IS NULL");
        }
        if (!hasColumn("shipments", "waiting_started_at")) {
            jdbcTemplate.execute("ALTER TABLE shipments ADD COLUMN waiting_started_at TIMESTAMP");
            log.info("SQLite miqrasiyası: shipments cədvəlinə waiting_started_at sütunu əlavə edildi.");
        }
        if (!hasColumn("shipments", "waiting_ended_at")) {
            jdbcTemplate.execute("ALTER TABLE shipments ADD COLUMN waiting_ended_at TIMESTAMP");
            log.info("SQLite miqrasiyası: shipments cədvəlinə waiting_ended_at sütunu əlavə edildi.");
        }
        if (!hasColumn("shipments", "free_waiting_minutes")) {
            jdbcTemplate.execute("ALTER TABLE shipments ADD COLUMN free_waiting_minutes INTEGER");
            log.info("SQLite miqrasiyası: shipments cədvəlinə free_waiting_minutes sütunu əlavə edildi.");
        }
        if (!hasColumn("shipments", "detention_rate_per_hour")) {
            jdbcTemplate.execute("ALTER TABLE shipments ADD COLUMN detention_rate_per_hour NUMERIC(10, 2)");
            log.info("SQLite miqrasiyası: shipments cədvəlinə detention_rate_per_hour sütunu əlavə edildi.");
        }
        if (!hasColumn("shipments", "detention_fee")) {
            jdbcTemplate.execute("ALTER TABLE shipments ADD COLUMN detention_fee NUMERIC(12, 2) NOT NULL DEFAULT 0.00");
            log.info("SQLite miqrasiyası: shipments cədvəlinə detention_fee sütunu əlavə edildi.");
        } else {
            jdbcTemplate.update("UPDATE shipments SET detention_fee = 0.00 WHERE detention_fee IS NULL");
        }
        if (!hasColumn("drivers", "max_volume_m3")) {
            jdbcTemplate.execute("ALTER TABLE drivers ADD COLUMN max_volume_m3 DOUBLE PRECISION DEFAULT 82.0");
            log.info("SQLite miqrasiyası: drivers cədvəlinə max_volume_m3 sütunu əlavə edildi.");
        }
        if (!hasColumn("drivers", "max_pallet_count")) {
            jdbcTemplate.execute("ALTER TABLE drivers ADD COLUMN max_pallet_count INTEGER DEFAULT 33");
            log.info("SQLite miqrasiyası: drivers cədvəlinə max_pallet_count sütunu əlavə edildi.");
        }
        if (!hasColumn("drivers", "has_refrigeration")) {
            jdbcTemplate.execute("ALTER TABLE drivers ADD COLUMN has_refrigeration BOOLEAN NOT NULL DEFAULT 0");
            log.info("SQLite miqrasiyası: drivers cədvəlinə has_refrigeration sütunu əlavə edildi.");
        } else {
            jdbcTemplate.update("UPDATE drivers SET has_refrigeration = 0 WHERE has_refrigeration IS NULL");
        }
        if (!hasColumn("drivers", "adr_certified")) {
            jdbcTemplate.execute("ALTER TABLE drivers ADD COLUMN adr_certified BOOLEAN NOT NULL DEFAULT 0");
            log.info("SQLite miqrasiyası: drivers cədvəlinə adr_certified sütunu əlavə edildi.");
        } else {
            jdbcTemplate.update("UPDATE drivers SET adr_certified = 0 WHERE adr_certified IS NULL");
        }
        if (!hasColumn("shipments", "volume_m3")) {
            jdbcTemplate.execute("ALTER TABLE shipments ADD COLUMN volume_m3 DOUBLE PRECISION");
            log.info("SQLite miqrasiyası: shipments cədvəlinə volume_m3 sütunu əlavə edildi.");
        }
        if (!hasColumn("shipments", "pallet_count")) {
            jdbcTemplate.execute("ALTER TABLE shipments ADD COLUMN pallet_count INTEGER");
            log.info("SQLite miqrasiyası: shipments cədvəlinə pallet_count sütunu əlavə edildi.");
        }
        if (!hasColumn("shipments", "requires_refrigeration")) {
            jdbcTemplate.execute("ALTER TABLE shipments ADD COLUMN requires_refrigeration BOOLEAN NOT NULL DEFAULT 0");
            log.info("SQLite miqrasiyası: shipments cədvəlinə requires_refrigeration sütunu əlavə edildi.");
        } else {
            jdbcTemplate.update("UPDATE shipments SET requires_refrigeration = 0 WHERE requires_refrigeration IS NULL");
        }
        if (!hasColumn("shipments", "is_hazmat")) {
            jdbcTemplate.execute("ALTER TABLE shipments ADD COLUMN is_hazmat BOOLEAN NOT NULL DEFAULT 0");
            log.info("SQLite miqrasiyası: shipments cədvəlinə is_hazmat sütunu əlavə edildi.");
        } else {
            jdbcTemplate.update("UPDATE shipments SET is_hazmat = 0 WHERE is_hazmat IS NULL");
        }
        if (!hasColumn("shipments", "is_food_grade")) {
            jdbcTemplate.execute("ALTER TABLE shipments ADD COLUMN is_food_grade BOOLEAN NOT NULL DEFAULT 0");
            log.info("SQLite miqrasiyası: shipments cədvəlinə is_food_grade sütunu əlavə edildi.");
        } else {
            jdbcTemplate.update("UPDATE shipments SET is_food_grade = 0 WHERE is_food_grade IS NULL");
        }
        if (!hasColumn("shipments", "trip_id")) {
            jdbcTemplate.execute("ALTER TABLE shipments ADD COLUMN trip_id BIGINT");
            jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_shipments_trip_id ON shipments(trip_id)");
            log.info("SQLite miqrasiyası: shipments cədvəlinə trip_id sütunu və indeks əlavə edildi.");
        }
        if (!hasColumn("shipments", "origin_latitude")) {
            jdbcTemplate.execute("ALTER TABLE shipments ADD COLUMN origin_latitude DOUBLE PRECISION");
            log.info("SQLite miqrasiyası: shipments cədvəlinə origin_latitude sütunu əlavə edildi.");
        }
        if (!hasColumn("shipments", "origin_longitude")) {
            jdbcTemplate.execute("ALTER TABLE shipments ADD COLUMN origin_longitude DOUBLE PRECISION");
            log.info("SQLite miqrasiyası: shipments cədvəlinə origin_longitude sütunu əlavə edildi.");
        }
        if (!hasColumn("sales_quotes", "origin_latitude")) {
            jdbcTemplate.execute("ALTER TABLE sales_quotes ADD COLUMN origin_latitude DOUBLE PRECISION");
            log.info("SQLite miqrasiyası: sales_quotes cədvəlinə origin_latitude sütunu əlavə edildi.");
        }
        if (!hasColumn("sales_quotes", "origin_longitude")) {
            jdbcTemplate.execute("ALTER TABLE sales_quotes ADD COLUMN origin_longitude DOUBLE PRECISION");
            log.info("SQLite miqrasiyası: sales_quotes cədvəlinə origin_longitude sütunu əlavə edildi.");
        }
        if (!hasColumn("shipments", "arrived_at_destination_at")) {
            jdbcTemplate.execute("ALTER TABLE shipments ADD COLUMN arrived_at_destination_at TIMESTAMP");
            log.info("SQLite miqrasiyası: shipments cədvəlinə arrived_at_destination_at sütunu əlavə edildi.");
        }
    }

    private boolean hasColumn(String tableName, String columnName) {
        Boolean exists = jdbcTemplate.execute((java.sql.Connection conn) -> {
            try (var rs = conn.getMetaData().getColumns(null, null, tableName, null)) {
                while (rs.next()) {
                    if (columnName.equalsIgnoreCase(rs.getString("COLUMN_NAME"))) {
                        return true;
                    }
                }
            }
            return false;
        });
        return Boolean.TRUE.equals(exists);
    }

    private void migrateOrphanedCompanyRecords() {
        int orphanedCount = countNullCompany("users")
                + countNullCompany("customers")
                + countNullCompany("drivers")
                + countNullCompany("shipments");

        if (orphanedCount == 0) {
            return;
        }

        Company legacyCompany = companyRepository.findByTaxNumber("0000000000")
                .orElseGet(() -> companyRepository.save(
                        Company.builder()
                                .name("Legacy Logistics")
                                .taxNumber("0000000000")
                                .address("Bakı, Azərbaycan")
                                .contactEmail("admin@legacy-logistics.az")
                                .isActive(true)
                                .build()
                ));

        Long companyId = legacyCompany.getId();
        int u = jdbcTemplate.update("UPDATE users SET company_id = ? WHERE company_id IS NULL", companyId);
        int c = jdbcTemplate.update("UPDATE customers SET company_id = ? WHERE company_id IS NULL", companyId);
        int d = jdbcTemplate.update("UPDATE drivers SET company_id = ? WHERE company_id IS NULL", companyId);
        int s = jdbcTemplate.update("UPDATE shipments SET company_id = ? WHERE company_id IS NULL", companyId);

        log.info("Köhnə məlumatlar '{}' (ID={}) şirkətinə bağlandı -> users: {}, customers: {}, drivers: {}, shipments: {}",
                legacyCompany.getName(), companyId, u, c, d, s);
    }

    private void normalizeShipmentPriorities() {
        int normalized = jdbcTemplate.update(
                "UPDATE shipments SET priority = UPPER(TRIM(priority)) " +
                        "WHERE priority IS NOT NULL AND UPPER(TRIM(priority)) IN ('LOW', 'NORMAL', 'HIGH', 'URGENT') " +
                        "AND priority <> UPPER(TRIM(priority))"
        );
        int defaulted = jdbcTemplate.update(
                "UPDATE shipments SET priority = 'NORMAL' " +
                        "WHERE priority IS NULL OR UPPER(TRIM(priority)) NOT IN ('LOW', 'NORMAL', 'HIGH', 'URGENT')"
        );
        if (normalized > 0 || defaulted > 0) {
            log.info("Shipments priority dəyərləri normallaşdırıldı -> uppercase: {}, default(NORMAL): {}", normalized, defaulted);
        }
    }

    private void linkExistingDriversToUsers() {
        int linked = jdbcTemplate.update(
                "UPDATE drivers SET user_id = (" +
                        "SELECT u.id FROM users u " +
                        "WHERE LOWER(u.email) = LOWER(drivers.email) " +
                        "AND u.company_id = drivers.company_id " +
                        "AND u.role = 'DRIVER' " +
                        "LIMIT 1" +
                        ") WHERE user_id IS NULL AND EXISTS (" +
                        "SELECT 1 FROM users u " +
                        "WHERE LOWER(u.email) = LOWER(drivers.email) " +
                        "AND u.company_id = drivers.company_id " +
                        "AND u.role = 'DRIVER'" +
                        ")"
        );
        if (linked > 0) {
            log.info("Mövcud {} sürücü profili uyğun User hesablarına bağlandı.", linked);
        }
    }

    private int countNullCompany(String tableName) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM " + tableName + " WHERE company_id IS NULL",
                Integer.class
        );
        return count != null ? count : 0;
    }
}