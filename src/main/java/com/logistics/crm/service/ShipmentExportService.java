package com.logistics.crm.service;

import com.logistics.crm.entity.Shipment;
import com.logistics.crm.enums.Priority;
import com.logistics.crm.enums.ShipmentStatus;
import com.logistics.crm.repository.ShipmentRepository;
import com.logistics.crm.repository.spec.ShipmentSpecification;
import lombok.RequiredArgsConstructor;
import org.apache.poi.ss.usermodel.BorderStyle;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.DataFormat;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.ss.usermodel.IndexedColors;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.VerticalAlignment;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFColor;
import org.apache.poi.xssf.usermodel.XSSFFont;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.List;

@Service
@RequiredArgsConstructor
public class ShipmentExportService {

    private static final String UTF8_BOM = "\uFEFF";
    private static final DateTimeFormatter DTF = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");

    private static final String[] HEADERS = {
            "ID",
            "İzləmə Nömrəsi",
            "Status",
            "Növ",
            "Prioritet",
            "Beynəlxalq",
            "Müştəri",
            "Sürücü",
            "Çıxış",
            "Təyinat",
            "Çəki (kq)",
            "Məsafə (km)",
            "Daşıma Haqqı",
            "Yanacaq Əlavəsi",
            "Beynəlxalq Rüsum",
            "Yekun Məbləğ",
            "Valyuta",
            "Gecikmə",
            "Yaradılma Tarixi",
            "Çatdırılma Tarixi",
            "Təhvil Alan",
            "Gömrük/CMR No",
            "Boşdayanma",
            "Daxili Xərc",
            "Xalis Mənfəət"
    };

    private final ShipmentRepository shipmentRepository;
    private final CurrentUserService currentUserService;

    @Transactional(readOnly = true)
    public byte[] exportShipmentsExcel(
            ShipmentStatus status,
            Boolean isInternational,
            LocalDate from,
            LocalDate to
    ) {
        List<Shipment> shipments = fetchFilteredShipments(status, isInternational, from, to);

        try (XSSFWorkbook workbook = new XSSFWorkbook();
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {

            XSSFSheet sheet = workbook.createSheet("Yüklər");
            DataFormat dataFormat = workbook.createDataFormat();

            // Başlıq stili: qalın ağ şrift, tünd göy fon, çərçivə
            XSSFFont headerFont = workbook.createFont();
            headerFont.setFontName("Arial");
            headerFont.setBold(true);
            headerFont.setFontHeightInPoints((short) 11);
            headerFont.setColor(IndexedColors.WHITE.getIndex());

            XSSFCellStyle headerStyle = workbook.createCellStyle();
            headerStyle.setFont(headerFont);
            headerStyle.setFillForegroundColor(new XSSFColor(new byte[]{(byte) 30, (byte) 58, (byte) 138}, null));
            headerStyle.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            headerStyle.setAlignment(HorizontalAlignment.LEFT);
            headerStyle.setVerticalAlignment(VerticalAlignment.CENTER);
            applyThinBorders(headerStyle);

            // Mətn hüceyrə stili (Azərbaycan şriftləri üçün Unicode Arial)
            XSSFFont bodyFont = workbook.createFont();
            bodyFont.setFontName("Arial");
            bodyFont.setFontHeightInPoints((short) 10);

            CellStyle textStyle = workbook.createCellStyle();
            textStyle.setFont(bodyFont);
            textStyle.setVerticalAlignment(VerticalAlignment.CENTER);
            applyThinBorders(textStyle);

            // Tam rəqəm stili (ID)
            CellStyle integerStyle = workbook.createCellStyle();
            integerStyle.cloneStyleFrom(textStyle);
            integerStyle.setDataFormat(dataFormat.getFormat("0"));
            integerStyle.setAlignment(HorizontalAlignment.RIGHT);

            // Ondalıq / Məbləğ rəqəm stili (çəki, məsafə, qiymətlər)
            CellStyle decimalStyle = workbook.createCellStyle();
            decimalStyle.cloneStyleFrom(textStyle);
            decimalStyle.setDataFormat(dataFormat.getFormat("#,##0.00"));
            decimalStyle.setAlignment(HorizontalAlignment.RIGHT);

            // Başlıq sətri
            Row headerRow = sheet.createRow(0);
            headerRow.setHeightInPoints(24f);
            int[] maxLengths = new int[HEADERS.length];
            for (int col = 0; col < HEADERS.length; col++) {
                Cell cell = headerRow.createCell(col);
                cell.setCellValue(HEADERS[col]);
                cell.setCellStyle(headerStyle);
                maxLengths[col] = HEADERS[col].length();
            }

            // Məlumat sətirləri
            int rowIdx = 1;
            for (Shipment s : shipments) {
                Row row = sheet.createRow(rowIdx++);
                row.setHeightInPoints(20f);

                BigDecimal freight = toMoney(s.getFreightCost());
                BigDecimal fuel = toMoney(s.getFuelSurcharge());
                BigDecimal intlFee = toMoney(s.getInternationalFee());
                BigDecimal detention = toMoney(s.getDetentionFee());
                BigDecimal total = freight.add(fuel).add(intlFee).add(detention).setScale(2, RoundingMode.HALF_UP);
                BigDecimal internalCost = toMoney(s.getCarrierCost())
                        .add(toMoney(s.getActualFuelCost()))
                        .add(toMoney(s.getTollAndOtherCost()))
                        .setScale(2, RoundingMode.HALF_UP);
                BigDecimal netProfit = total.subtract(internalCost).setScale(2, RoundingMode.HALF_UP);

                String driverName = (s.getDriver() != null)
                        ? s.getDriver().getFirstName() + " " + s.getDriver().getLastName()
                        + " (" + s.getDriver().getVehiclePlate() + ")"
                        : "";
                String customerName = (s.getCustomer() != null) ? safeStr(s.getCustomer().getCompanyName()) : "";
                Priority prio = s.getPriority() != null ? s.getPriority() : Priority.NORMAL;

                double weightVal = s.getWeight() != null ? s.getWeight() : 0.0;
                double distanceVal = s.getDistanceKm() != null ? s.getDistanceKm() : 0.0;

                setNumericCell(row, 0, s.getId() != null ? s.getId() : 0L, integerStyle, maxLengths);
                setTextCell(row, 1, safeStr(s.getTrackingNumber()), textStyle, maxLengths);
                setTextCell(row, 2, s.getStatus() != null ? s.getStatus().getDisplayName() : "", textStyle, maxLengths);
                setTextCell(row, 3, s.getType() != null ? s.getType().getDisplayName() : "", textStyle, maxLengths);
                setTextCell(row, 4, prio.getDisplayName(), textStyle, maxLengths);
                setTextCell(row, 5, Boolean.TRUE.equals(s.getIsInternational()) ? "Bəli" : "Xeyr", textStyle, maxLengths);
                setTextCell(row, 6, customerName, textStyle, maxLengths);
                setTextCell(row, 7, driverName, textStyle, maxLengths);
                setTextCell(row, 8, safeStr(s.getOrigin()), textStyle, maxLengths);
                setTextCell(row, 9, safeStr(s.getDestination()), textStyle, maxLengths);

                setNumericCell(row, 10, weightVal, decimalStyle, maxLengths);
                setNumericCell(row, 11, distanceVal, decimalStyle, maxLengths);
                setNumericCell(row, 12, freight.doubleValue(), decimalStyle, maxLengths);
                setNumericCell(row, 13, fuel.doubleValue(), decimalStyle, maxLengths);
                setNumericCell(row, 14, intlFee.doubleValue(), decimalStyle, maxLengths);
                setNumericCell(row, 15, total.doubleValue(), decimalStyle, maxLengths);

                setTextCell(row, 16, safeStr(s.getCurrency()), textStyle, maxLengths);
                setTextCell(row, 17, Boolean.TRUE.equals(s.getIsLate()) ? "Bəli" : "Xeyr", textStyle, maxLengths);
                setTextCell(row, 18, s.getCreatedAt() != null ? DTF.format(s.getCreatedAt()) : "", textStyle, maxLengths);
                setTextCell(row, 19, s.getDeliveredAt() != null ? DTF.format(s.getDeliveredAt()) : "", textStyle, maxLengths);
                setTextCell(row, 20, safeStr(s.getReceiverName()), textStyle, maxLengths);
                setTextCell(row, 21, safeStr(s.getCustomsDeclarationNumber()), textStyle, maxLengths);
                setNumericCell(row, 22, detention.doubleValue(), decimalStyle, maxLengths);
                setNumericCell(row, 23, internalCost.doubleValue(), decimalStyle, maxLengths);
                setNumericCell(row, 24, netProfit.doubleValue(), decimalStyle, maxLengths);
            }

            // Başlıq sətrini sabitlə və auto-filter əlavə et
            sheet.createFreezePane(0, 1);
            sheet.setAutoFilter(new CellRangeAddress(0, Math.max(0, rowIdx - 1), 0, HEADERS.length - 1));

            // Sütun enlərini autoSizeColumn ilə tənzimlə (+ rahat oxunuş üçün əlavə boşluq)
            for (int col = 0; col < HEADERS.length; col++) {
                try {
                    sheet.autoSizeColumn(col);
                    int paddedWidth = Math.min(255 * 256, sheet.getColumnWidth(col) + 640);
                    int minWidth = Math.max(10 * 256, (HEADERS[col].length() + 4) * 256);
                    sheet.setColumnWidth(col, Math.max(paddedWidth, minWidth));
                } catch (Throwable ex) {
                    int fallbackWidth = Math.min(60 * 256, Math.max(12, maxLengths[col] + 4) * 280);
                    sheet.setColumnWidth(col, fallbackWidth);
                }
            }

            workbook.write(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException("Excel faylı yaradılarkən xəta baş verdi!", e);
        }
    }

    @Transactional(readOnly = true)
    public byte[] exportShipmentsCsv(
            ShipmentStatus status,
            Boolean isInternational,
            LocalDate from,
            LocalDate to
    ) {
        List<Shipment> shipments = fetchFilteredShipments(status, isInternational, from, to);

        StringBuilder sb = new StringBuilder();
        sb.append(UTF8_BOM);
        sb.append(String.join(",", HEADERS)).append("\r\n");

        for (Shipment s : shipments) {
            BigDecimal freight = toMoney(s.getFreightCost());
            BigDecimal fuel = toMoney(s.getFuelSurcharge());
            BigDecimal intlFee = toMoney(s.getInternationalFee());
            BigDecimal detention = toMoney(s.getDetentionFee());
            BigDecimal total = freight.add(fuel).add(intlFee).add(detention).setScale(2, RoundingMode.HALF_UP);
            BigDecimal internalCost = toMoney(s.getCarrierCost())
                    .add(toMoney(s.getActualFuelCost()))
                    .add(toMoney(s.getTollAndOtherCost()))
                    .setScale(2, RoundingMode.HALF_UP);
            BigDecimal netProfit = total.subtract(internalCost).setScale(2, RoundingMode.HALF_UP);

            String driverName = (s.getDriver() != null)
                    ? s.getDriver().getFirstName() + " " + s.getDriver().getLastName() + " (" + s.getDriver().getVehiclePlate() + ")"
                    : "";
            String customerName = (s.getCustomer() != null) ? s.getCustomer().getCompanyName() : "";
            Priority prio = s.getPriority() != null ? s.getPriority() : Priority.NORMAL;

            String[] row = new String[]{
                    String.valueOf(s.getId()),
                    escapeText(s.getTrackingNumber()),
                    escapeText(s.getStatus() != null ? s.getStatus().getDisplayName() : ""),
                    escapeText(s.getType() != null ? s.getType().getDisplayName() : ""),
                    escapeText(prio.getDisplayName()),
                    Boolean.TRUE.equals(s.getIsInternational()) ? "Bəli" : "Xeyr",
                    escapeText(customerName),
                    escapeText(driverName),
                    escapeText(s.getOrigin()),
                    escapeText(s.getDestination()),
                    s.getWeight() != null ? String.valueOf(s.getWeight()) : "0",
                    s.getDistanceKm() != null ? String.valueOf(s.getDistanceKm()) : "0",
                    freight.toPlainString(),
                    fuel.toPlainString(),
                    intlFee.toPlainString(),
                    total.toPlainString(),
                    escapeText(s.getCurrency()),
                    Boolean.TRUE.equals(s.getIsLate()) ? "Bəli" : "Xeyr",
                    s.getCreatedAt() != null ? DTF.format(s.getCreatedAt()) : "",
                    s.getDeliveredAt() != null ? DTF.format(s.getDeliveredAt()) : "",
                    escapeText(s.getReceiverName()),
                    escapeText(s.getCustomsDeclarationNumber()),
                    detention.toPlainString(),
                    internalCost.toPlainString(),
                    netProfit.toPlainString()
            };

            sb.append(String.join(",", row)).append("\r\n");
        }

        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    private List<Shipment> fetchFilteredShipments(
            ShipmentStatus status,
            Boolean isInternational,
            LocalDate from,
            LocalDate to
    ) {
        if (from != null && to != null && from.isAfter(to)) {
            throw new IllegalArgumentException("Başlanğıc tarixi (from) bitiş tarixindən (to) sonra ola bilməz!");
        }

        Long companyId = currentUserService.getCurrentCompanyId();
        LocalDateTime fromDt = (from != null) ? from.atStartOfDay() : null;
        LocalDateTime toDt = (to != null) ? to.atTime(LocalTime.MAX) : null;

        var spec = ShipmentSpecification.filter(
                companyId, status, null, null, isInternational, null, null, null, fromDt, toDt
        );
        return shipmentRepository.findAll(spec, Sort.by(Sort.Direction.DESC, "id"));
    }

    private void setTextCell(Row row, int col, String value, CellStyle style, int[] maxLengths) {
        Cell cell = row.createCell(col);
        String text = value != null ? value : "";
        cell.setCellValue(text);
        cell.setCellStyle(style);
        if (text.length() > maxLengths[col]) {
            maxLengths[col] = text.length();
        }
    }

    private void setNumericCell(Row row, int col, double value, CellStyle style, int[] maxLengths) {
        Cell cell = row.createCell(col);
        cell.setCellValue(value);
        cell.setCellStyle(style);
        int len = String.format("%.2f", value).length();
        if (len > maxLengths[col]) {
            maxLengths[col] = len;
        }
    }

    private void applyThinBorders(CellStyle style) {
        style.setBorderTop(BorderStyle.THIN);
        style.setBorderBottom(BorderStyle.THIN);
        style.setBorderLeft(BorderStyle.THIN);
        style.setBorderRight(BorderStyle.THIN);
        style.setTopBorderColor(IndexedColors.GREY_25_PERCENT.getIndex());
        style.setBottomBorderColor(IndexedColors.GREY_25_PERCENT.getIndex());
        style.setLeftBorderColor(IndexedColors.GREY_25_PERCENT.getIndex());
        style.setRightBorderColor(IndexedColors.GREY_25_PERCENT.getIndex());
    }

    private String safeStr(String raw) {
        return raw != null ? raw : "";
    }

    /**
     * CSV Formula Injection qoruması (=, +, -, @, TAB, CR) və RFC 4180 qaydaları ilə təhlükəsiz escape.
     */
    static String escapeText(String raw) {
        if (raw == null) {
            return "";
        }
        String sanitized = raw;
        if (!sanitized.isEmpty()) {
            char first = sanitized.charAt(0);
            if (first == '=' || first == '+' || first == '-' || first == '@' || first == '\t' || first == '\r') {
                sanitized = "'" + sanitized;
            }
        }

        boolean needsQuotes = sanitized.indexOf(',') >= 0
                || sanitized.indexOf('"') >= 0
                || sanitized.indexOf('\n') >= 0
                || sanitized.indexOf('\r') >= 0;

        if (needsQuotes) {
            return "\"" + sanitized.replace("\"", "\"\"") + "\"";
        }
        return sanitized;
    }

    private BigDecimal toMoney(BigDecimal val) {
        return (val != null ? val : BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
    }
}
