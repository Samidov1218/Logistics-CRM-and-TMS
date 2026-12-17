package com.logistics.crm.service;

import com.logistics.crm.entity.Company;
import com.logistics.crm.entity.CompanySettings;
import com.logistics.crm.entity.Customer;
import com.logistics.crm.entity.Driver;
import com.logistics.crm.entity.Shipment;
import com.lowagie.text.Document;
import com.lowagie.text.DocumentException;
import com.lowagie.text.Element;
import com.lowagie.text.Font;
import com.lowagie.text.FontFactory;
import com.lowagie.text.Image;
import com.lowagie.text.PageSize;
import com.lowagie.text.Paragraph;
import com.lowagie.text.Phrase;
import com.lowagie.text.Rectangle;
import com.lowagie.text.pdf.BaseFont;
import com.lowagie.text.pdf.ColumnText;
import com.lowagie.text.pdf.PdfContentByte;
import com.lowagie.text.pdf.PdfPCell;
import com.lowagie.text.pdf.PdfPTable;
import com.lowagie.text.pdf.PdfPageEventHelper;
import com.lowagie.text.pdf.PdfTemplate;
import com.lowagie.text.pdf.PdfWriter;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

@Slf4j
@Service
@RequiredArgsConstructor
public class InvoiceService {

    private static final List<String> UNICODE_FONT_PATHS = List.of(
            "C:/Windows/Fonts/arial.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
            "/System/Library/Fonts/Supplemental/Arial.ttf"
    );

    private static final List<String> UNICODE_BOLD_FONT_PATHS = List.of(
            "C:/Windows/Fonts/arialbd.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
            "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
    );

    private static final Color BRAND_TEAL = new Color(90, 129, 135);       // #5A8187
    private static final Color INK_DARK = new Color(31, 41, 55);           // #1F2937
    private static final Color INK_MUTED = new Color(75, 85, 99);          // #4B5563
    private static final Color RULE_LIGHT = new Color(203, 213, 225);      // #CBD5E1
    private static final Color RULE_DARK = new Color(100, 116, 139);       // #64748B
    private static final Color TABLE_HEADER_BG = new Color(217, 221, 226); // #D9DDE2
    private static final Color ROW_ZEBRA_BG = new Color(243, 245, 247);    // #F3F5F7
    private static final Color ROW_WHITE = Color.WHITE;

    private static final DateTimeFormatter DTF = DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm");

    private final Clock clock;
    private final CompanySettingsService companySettingsService;
    private final CompanyLogoStorageService companyLogoStorageService;

    public byte[] generateShipmentInvoice(Shipment shipment) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        Document document = new Document(PageSize.A4, 36f, 36f, 30f, 52f);

        Company company = shipment.getCompany();
        CompanySettings settings = (company != null)
                ? companySettingsService.getEffectiveSettings(company)
                : null;

        String companyName = (company != null && hasText(company.getName()))
                ? company.getName().trim()
                : "Logistika TMS";

        BaseFont regularBase = resolveBaseFont(UNICODE_FONT_PATHS, BaseFont.HELVETICA);
        BaseFont boldBase = resolveBaseFont(UNICODE_BOLD_FONT_PATHS, BaseFont.HELVETICA_BOLD);

        Font topHeaderFont = createFont(regularBase, 8.2f, INK_MUTED);
        Font topHeaderBoldFont = createFont(boldBase, 8.5f, INK_DARK);
        Font invoiceTitleFont = createFont(boldBase, 14.5f, INK_DARK);
        Font sectionHeadingFont = createFont(boldBase, 10.2f, INK_DARK);
        Font labelFont = createFont(boldBase, 8.6f, INK_MUTED);
        Font valueFont = createFont(regularBase, 8.8f, INK_DARK);
        Font valueBoldFont = createFont(boldBase, 9.0f, INK_DARK);
        Font tableHeaderFont = createFont(boldBase, 8.8f, INK_DARK);
        Font tableCellFont = createFont(regularBase, 8.8f, INK_DARK);
        Font tableCellMutedFont = createFont(regularBase, 8.0f, INK_MUTED);
        Font totalBoldFont = createFont(boldBase, 10.5f, INK_DARK);
        Font emblemInitialsFont = createFont(boldBase, 13.5f, Color.WHITE);
        Font emblemNameFont = createFont(boldBase, 11.5f, BRAND_TEAL);
        Font footerFont = createFont(regularBase, 8.2f, INK_MUTED);

        try {
            PdfWriter writer = PdfWriter.getInstance(document, out);
            writer.setPageEvent(new CorporateInvoiceFooter(companyName, footerFont));
            document.open();

            // 1. Üst başlıq (iki nazik üfüqi xətt arasında, mərkəzlənmiş kiçik mətn)
            addTopContactBanner(document, company, settings, companyName, topHeaderBoldFont, topHeaderFont);

            // 2. Başlıq bloku (3 sütunlu sərhədsiz cədvəl: Loqo/Emblem | Başlıq | Meta)
            addHeaderBlock(
                    document, shipment, company, settings, companyName,
                    emblemInitialsFont, emblemNameFont, invoiceTitleFont, labelFont, valueFont, valueBoldFont
            );

            // 3. 2 sütunlu ünvan və daşıma bloku (Ödəyici / Müştəri | Daşıma və Çatdırılma)
            addAddressAndRouteBlock(document, shipment, sectionHeadingFont, labelFont, valueFont, valueBoldFont);

            // 4. Daşıma Xidmətləri cədvəli
            String currency = hasText(shipment.getCurrency()) ? shipment.getCurrency().trim().toUpperCase(Locale.ROOT) : "EUR";
            BigDecimal freightCost = toMoney(shipment.getFreightCost());
            BigDecimal fuelSurcharge = toMoney(shipment.getFuelSurcharge());
            BigDecimal internationalFee = toMoney(shipment.getInternationalFee());
            BigDecimal detentionFee = toMoney(shipment.getDetentionFee());
            BigDecimal totalAmount = freightCost.add(fuelSurcharge).add(internationalFee).add(detentionFee)
                    .setScale(2, RoundingMode.HALF_UP);

            addServicesTable(
                    document, shipment, currency, freightCost, fuelSurcharge, internationalFee, detentionFee,
                    sectionHeadingFont, tableHeaderFont, tableCellFont, tableCellMutedFont
            );

            // 5. Sağa düzülmüş "Faktura Yekunu" bloku (üstündə tam enli üfüqi xətt)
            addInvoiceSummaryBlock(
                    document, currency, freightCost, fuelSurcharge, internationalFee, detentionFee, totalAmount,
                    sectionHeadingFont, labelFont, valueFont, totalBoldFont
            );

            // 6. Qeydlər bölməsi (deliveryNote və/və ya company invoiceNotes)
            addNotesSection(document, shipment, settings, sectionHeadingFont, valueFont, labelFont);

            document.close();
        } catch (DocumentException e) {
            throw new RuntimeException("PDF yaradılarkən xəta baş verdi: " + e.getMessage(), e);
        }

        return out.toByteArray();
    }

    private void addTopContactBanner(
            Document document,
            Company company,
            CompanySettings settings,
            String companyName,
            Font boldFont,
            Font regularFont
    ) throws DocumentException {
        String address = (company != null && hasText(company.getAddress()))
                ? company.getAddress().trim()
                : (settings != null && hasText(settings.getWarehouseName()) ? settings.getWarehouseName().trim() : null);

        String line1 = hasText(address) ? companyName + " • " + address : companyName;

        String phone = firstNonBlank(
                settings != null ? settings.getCompanyPhone() : null,
                company != null ? company.getContactPhone() : null
        );
        String email = firstNonBlank(
                settings != null ? settings.getCompanyEmail() : null,
                company != null ? company.getContactEmail() : null
        );
        String website = settings != null ? trimOrNull(settings.getCompanyWebsite()) : null;

        List<String> contactParts = new ArrayList<>();
        if (hasText(phone)) contactParts.add(phone);
        if (hasText(email)) contactParts.add(email);
        if (hasText(website)) contactParts.add(website);
        String line2 = String.join(" • ", contactParts);

        PdfPTable banner = new PdfPTable(1);
        banner.setWidthPercentage(100);
        banner.setSpacingAfter(14f);

        PdfPCell cell = new PdfPCell();
        cell.setBorder(Rectangle.TOP | Rectangle.BOTTOM);
        cell.setBorderWidthTop(0.75f);
        cell.setBorderWidthBottom(0.75f);
        cell.setBorderColorTop(RULE_LIGHT);
        cell.setBorderColorBottom(RULE_LIGHT);
        cell.setPaddingTop(6f);
        cell.setPaddingBottom(6f);
        cell.setHorizontalAlignment(Element.ALIGN_CENTER);

        Paragraph p1 = new Paragraph(line1, boldFont);
        p1.setAlignment(Element.ALIGN_CENTER);
        cell.addElement(p1);

        if (hasText(line2)) {
            Paragraph p2 = new Paragraph(line2, regularFont);
            p2.setAlignment(Element.ALIGN_CENTER);
            p2.setSpacingBefore(2f);
            cell.addElement(p2);
        }

        banner.addCell(cell);
        document.add(banner);
    }

    private void addHeaderBlock(
            Document document,
            Shipment shipment,
            Company company,
            CompanySettings settings,
            String companyName,
            Font emblemInitialsFont,
            Font emblemNameFont,
            Font titleFont,
            Font labelFont,
            Font valueFont,
            Font valueBoldFont
    ) throws DocumentException {
        PdfPTable headerTable = new PdfPTable(3);
        headerTable.setWidthPercentage(100);
        headerTable.setWidths(new float[]{29f, 32f, 39f});
        headerTable.setSpacingAfter(16f);

        // Sol: Yüklənmiş real loqo və ya avtomatik vektor emblem
        PdfPCell leftCell = new PdfPCell();
        leftCell.setBorder(Rectangle.NO_BORDER);
        leftCell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        leftCell.setPaddingRight(8f);

        Image logoImage = tryLoadCompanyLogoImage(settings);
        if (logoImage != null) {
            logoImage.scaleToFit(142f, 46f);
            logoImage.setAlignment(Element.ALIGN_LEFT);
            leftCell.addElement(logoImage);
        } else {
            leftCell.addElement(buildVectorEmblem(companyName, emblemInitialsFont, emblemNameFont));
        }
        headerTable.addCell(leftCell);

        // Mərkəz: Böyük təmiz başlıq
        boolean isInternational = Boolean.TRUE.equals(shipment.getIsInternational());
        String invoiceTitle = isInternational ? "BEYNƏLXALQ YÜK FAKTURASI" : "YÜK FAKTURASI";

        PdfPCell centerCell = new PdfPCell();
        centerCell.setBorder(Rectangle.NO_BORDER);
        centerCell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        centerCell.setHorizontalAlignment(Element.ALIGN_CENTER);
        centerCell.setPaddingLeft(4f);
        centerCell.setPaddingRight(4f);

        Paragraph titlePara = new Paragraph(invoiceTitle, titleFont);
        titlePara.setAlignment(Element.ALIGN_CENTER);
        centerCell.addElement(titlePara);
        headerTable.addCell(centerCell);

        // Sağ: Meta məlumatlar (label / dəyər cütləri)
        PdfPCell rightCell = new PdfPCell();
        rightCell.setBorder(Rectangle.NO_BORDER);
        rightCell.setVerticalAlignment(Element.ALIGN_TOP);
        rightCell.setPaddingLeft(8f);

        PdfPTable metaTable = new PdfPTable(2);
        metaTable.setWidthPercentage(100);
        metaTable.setWidths(new float[]{44f, 56f});

        LocalDateTime invoiceDate = shipment.getCreatedAt() != null
                ? shipment.getCreatedAt()
                : LocalDateTime.now(clock);

        addMetaRow(metaTable, "Faktura №:", safe(shipment.getTrackingNumber()), labelFont, valueBoldFont);
        addMetaRow(metaTable, "Tarix:", DTF.format(invoiceDate), labelFont, valueFont);
        addMetaRow(metaTable, "Status:",
                shipment.getStatus() != null ? shipment.getStatus().getDisplayName() : "-", labelFont, valueFont);

        String transportKind = isInternational ? "Beynəlxalq" : "Daxili";
        if (shipment.getType() != null) {
            transportKind = transportKind + " (" + shipment.getType().getDisplayName() + ")";
        }
        addMetaRow(metaTable, "Daşıma Növü:", transportKind, labelFont, valueFont);

        Driver driver = shipment.getDriver();
        if (driver != null) {
            String driverInfo = (safe(driver.getFirstName()) + " " + safe(driver.getLastName())).trim();
            if (hasText(driver.getVehiclePlate())) {
                driverInfo += " / " + driver.getVehiclePlate().trim();
            }
            addMetaRow(metaTable, "Sürücü / Nömrə:", driverInfo, labelFont, valueFont);
        }

        if (isInternational && hasText(shipment.getCustomsDeclarationNumber())) {
            addMetaRow(metaTable, "CMR / Gömrük №:", shipment.getCustomsDeclarationNumber().trim(), labelFont, valueFont);
        }

        String effectiveTaxId = firstNonBlank(
                settings != null ? settings.getTaxId() : null,
                company != null ? company.getTaxNumber() : null
        );
        if (hasText(effectiveTaxId)) {
            addMetaRow(metaTable, "VÖEN:", effectiveTaxId, labelFont, valueFont);
        }

        rightCell.addElement(metaTable);
        headerTable.addCell(rightCell);

        document.add(headerTable);
    }

    private PdfPTable buildVectorEmblem(String companyName, Font initialsFont, Font nameFont) throws DocumentException {
        String initials = extractInitials(companyName);
        String shortName = extractShortBrandName(companyName);

        PdfPTable emblem = new PdfPTable(2);
        emblem.setWidthPercentage(92f);
        emblem.setHorizontalAlignment(Element.ALIGN_LEFT);
        emblem.setWidths(new float[]{28f, 72f});

        PdfPCell squareCell = new PdfPCell(new Phrase(initials, initialsFont));
        squareCell.setBackgroundColor(BRAND_TEAL);
        squareCell.setBorder(Rectangle.BOX);
        squareCell.setBorderWidth(1.8f);
        squareCell.setBorderColor(BRAND_TEAL);
        squareCell.setHorizontalAlignment(Element.ALIGN_CENTER);
        squareCell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        squareCell.setPaddingTop(8f);
        squareCell.setPaddingBottom(8f);
        squareCell.setPaddingLeft(4f);
        squareCell.setPaddingRight(4f);
        emblem.addCell(squareCell);

        PdfPCell brandCell = new PdfPCell(new Phrase(shortName, nameFont));
        brandCell.setBackgroundColor(Color.WHITE);
        brandCell.setBorder(Rectangle.BOX);
        brandCell.setBorderWidth(1.8f);
        brandCell.setBorderColor(BRAND_TEAL);
        brandCell.setHorizontalAlignment(Element.ALIGN_CENTER);
        brandCell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        brandCell.setPaddingTop(8f);
        brandCell.setPaddingBottom(8f);
        brandCell.setPaddingLeft(6f);
        brandCell.setPaddingRight(6f);
        emblem.addCell(brandCell);

        return emblem;
    }

    private void addAddressAndRouteBlock(
            Document document,
            Shipment shipment,
            Font headingFont,
            Font labelFont,
            Font valueFont,
            Font valueBoldFont
    ) throws DocumentException {
        PdfPTable infoGrid = new PdfPTable(2);
        infoGrid.setWidthPercentage(100);
        infoGrid.setWidths(new float[]{48f, 52f});
        infoGrid.setSpacingAfter(16f);

        // Sol: Ödəyici / Müştəri
        PdfPCell customerCell = new PdfPCell();
        customerCell.setBorder(Rectangle.NO_BORDER);
        customerCell.setPaddingRight(14f);

        customerCell.addElement(buildSectionHeading("Ödəyici / Müştəri", headingFont));
        Customer customer = shipment.getCustomer();
        if (customer != null) {
            if (hasText(customer.getCompanyName())) {
                Paragraph p = new Paragraph(customer.getCompanyName().trim(), valueBoldFont);
                p.setSpacingBefore(4f);
                customerCell.addElement(p);
            }
            if (hasText(customer.getFullName())) {
                customerCell.addElement(buildKeyValueLine("Əlaqədar şəxs: ", customer.getFullName().trim(), labelFont, valueFont));
            }
            if (hasText(customer.getPhone())) {
                customerCell.addElement(buildKeyValueLine("Telefon: ", customer.getPhone().trim(), labelFont, valueFont));
            }
            if (hasText(customer.getEmail())) {
                customerCell.addElement(buildKeyValueLine("E-poçt: ", customer.getEmail().trim(), labelFont, valueFont));
            }
            if (hasText(customer.getAddress())) {
                customerCell.addElement(buildKeyValueLine("Ünvan: ", customer.getAddress().trim(), labelFont, valueFont));
            }
        } else {
            customerCell.addElement(new Paragraph("-", valueFont));
        }
        infoGrid.addCell(customerCell);

        // Sağ: Daşıma və Çatdırılma
        PdfPCell routeCell = new PdfPCell();
        routeCell.setBorder(Rectangle.NO_BORDER);
        routeCell.setPaddingLeft(14f);

        routeCell.addElement(buildSectionHeading("Daşıma və Çatdırılma", headingFont));
        Paragraph originLine = buildKeyValueLine("Çıxış ünvanı: ", safe(shipment.getOrigin()), labelFont, valueFont);
        originLine.setSpacingBefore(4f);
        routeCell.addElement(originLine);
        routeCell.addElement(buildKeyValueLine("Təyinat ünvanı: ", safe(shipment.getDestination()), labelFont, valueFont));
        routeCell.addElement(buildKeyValueLine(
                "Çəki / Məsafə: ",
                formatNumber(shipment.getWeight()) + " kq • " + formatNumber(shipment.getDistanceKm()) + " km",
                labelFont,
                valueFont
        ));
        if (shipment.getScheduledAt() != null) {
            routeCell.addElement(buildKeyValueLine("Son çatdırılma vaxtı: ", DTF.format(shipment.getScheduledAt()), labelFont, valueFont));
        }
        if (shipment.getDeliveredAt() != null) {
            String deliveredText = DTF.format(shipment.getDeliveredAt());
            if (hasText(shipment.getReceiverName())) {
                deliveredText += " (Təhvil alan: " + shipment.getReceiverName().trim() + ")";
            }
            routeCell.addElement(buildKeyValueLine("Çatdırılma tarixi: ", deliveredText, labelFont, valueFont));
        } else if (hasText(shipment.getReceiverName())) {
            routeCell.addElement(buildKeyValueLine("Təhvil alan: ", shipment.getReceiverName().trim(), labelFont, valueFont));
        }
        infoGrid.addCell(routeCell);

        document.add(infoGrid);
    }

    private void addServicesTable(
            Document document,
            Shipment shipment,
            String currency,
            BigDecimal freightCost,
            BigDecimal fuelSurcharge,
            BigDecimal internationalFee,
            BigDecimal detentionFee,
            Font sectionHeadingFont,
            Font headerFont,
            Font cellFont,
            Font cellMutedFont
    ) throws DocumentException {
        Paragraph heading = new Paragraph("Daşıma Xidmətləri", sectionHeadingFont);
        heading.setSpacingAfter(6f);
        document.add(heading);

        PdfPTable table = new PdfPTable(5);
        table.setWidthPercentage(100);
        table.setWidths(new float[]{6f, 18f, 42f, 17f, 17f});
        table.setSpacingAfter(12f);

        addServiceHeaderCell(table, "#", Element.ALIGN_CENTER, headerFont);
        addServiceHeaderCell(table, "Miqdar / Ölçü", Element.ALIGN_LEFT, headerFont);
        addServiceHeaderCell(table, "Xidmət Təsviri", Element.ALIGN_LEFT, headerFont);
        addServiceHeaderCell(table, "Vahid Qiymət", Element.ALIGN_RIGHT, headerFont);
        addServiceHeaderCell(table, "Məbləğ", Element.ALIGN_RIGHT, headerFont);

        int lineNo = 1;

        // 1. Əsas yük daşıma xidməti
        String qtyDesc = formatNumber(shipment.getDistanceKm()) + " km / " + formatNumber(shipment.getWeight()) + " kq";
        String mainServiceDesc = "Yük daşıma xidməti: " + safe(shipment.getOrigin()) + " -> " + safe(shipment.getDestination());
        String priorityNote = shipment.getPriority() != null
                ? "Prioritet: " + shipment.getPriority().getDisplayName()
                : null;
        addServiceDataRow(
                table, lineNo++, qtyDesc, mainServiceDesc, priorityNote,
                formatMoney(freightCost, currency), formatMoney(freightCost, currency),
                cellFont, cellMutedFont
        );

        // 2. Yanacaq əlavəsi (yalnız > 0 olduqda)
        if (fuelSurcharge.compareTo(BigDecimal.ZERO) > 0) {
            addServiceDataRow(
                    table, lineNo++, "1 xidmət", "Yanacaq əlavəsi (Fuel Surcharge)", null,
                    formatMoney(fuelSurcharge, currency), formatMoney(fuelSurcharge, currency),
                    cellFont, cellMutedFont
            );
        }

        // 3. Sabit beynəlxalq / gömrük rüsumu (yalnız > 0 olduqda)
        if (internationalFee.compareTo(BigDecimal.ZERO) > 0) {
            addServiceDataRow(
                    table, lineNo++, "1 xidmət", "Sabit beynəlxalq / gömrük rüsumu",
                    hasText(shipment.getCustomsDeclarationNumber())
                            ? "Bəyannamə №: " + shipment.getCustomsDeclarationNumber().trim()
                            : null,
                    formatMoney(internationalFee, currency), formatMoney(internationalFee, currency),
                    cellFont, cellMutedFont
            );
        }

        // 4. Boşdayanma (Demurrage) haqqı (yalnız > 0 olduqda)
        if (detentionFee.compareTo(BigDecimal.ZERO) > 0) {
            String waitingDetail = null;
            if (shipment.getWaitingStartedAt() != null && shipment.getWaitingEndedAt() != null) {
                long mins = Math.max(0L, java.time.Duration.between(shipment.getWaitingStartedAt(), shipment.getWaitingEndedAt()).toMinutes());
                int free = shipment.getFreeWaitingMinutes() != null ? shipment.getFreeWaitingMinutes() : 120;
                waitingDetail = "Ümumi gözləmə: " + mins + " dəq (ödənişsiz limit: " + free + " dəq)";
            }
            addServiceDataRow(
                    table, lineNo, "1 xidmət", "Boşdayanma (Demurrage) haqqı", waitingDetail,
                    formatMoney(detentionFee, currency), formatMoney(detentionFee, currency),
                    cellFont, cellMutedFont
            );
        }

        document.add(table);
    }

    private void addInvoiceSummaryBlock(
            Document document,
            String currency,
            BigDecimal freightCost,
            BigDecimal fuelSurcharge,
            BigDecimal internationalFee,
            BigDecimal detentionFee,
            BigDecimal totalAmount,
            Font sectionHeadingFont,
            Font labelFont,
            Font valueFont,
            Font totalBoldFont
    ) throws DocumentException {
        // Tam enli üfüqi xətt
        PdfPTable divider = new PdfPTable(1);
        divider.setWidthPercentage(100);
        divider.setSpacingAfter(8f);
        PdfPCell lineCell = new PdfPCell();
        lineCell.setBorder(Rectangle.TOP);
        lineCell.setBorderWidthTop(1.0f);
        lineCell.setBorderColorTop(RULE_DARK);
        lineCell.setFixedHeight(2f);
        divider.addCell(lineCell);
        document.add(divider);

        // Sağa düzülmüş Faktura Yekunu cədvəli
        PdfPTable summaryTable = new PdfPTable(2);
        summaryTable.setWidthPercentage(46f);
        summaryTable.setHorizontalAlignment(Element.ALIGN_RIGHT);
        summaryTable.setWidths(new float[]{54f, 46f});
        summaryTable.setSpacingAfter(14f);

        PdfPCell titleCell = new PdfPCell(new Phrase("Faktura Yekunu", sectionHeadingFont));
        titleCell.setColspan(2);
        titleCell.setBorder(Rectangle.BOTTOM);
        titleCell.setBorderWidthBottom(0.6f);
        titleCell.setBorderColorBottom(RULE_LIGHT);
        titleCell.setPaddingBottom(5f);
        summaryTable.addCell(titleCell);

        addSummaryRow(summaryTable, "Valyuta:", currency, labelFont, valueFont, false);
        addSummaryRow(summaryTable, "Daşıma haqqı:", formatMoney(freightCost, currency), labelFont, valueFont, false);
        addSummaryRow(summaryTable, "Yanacaq əlavəsi:", formatMoney(fuelSurcharge, currency), labelFont, valueFont, false);
        if (internationalFee.compareTo(BigDecimal.ZERO) > 0) {
            addSummaryRow(summaryTable, "Beynəlxalq rüsum:", formatMoney(internationalFee, currency), labelFont, valueFont, false);
        }
        if (detentionFee.compareTo(BigDecimal.ZERO) > 0) {
            addSummaryRow(summaryTable, "Boşdayanma (Demurrage):", formatMoney(detentionFee, currency), labelFont, valueFont, false);
        }
        addSummaryRow(summaryTable, "Yekun Məbləğ:", formatMoney(totalAmount, currency), totalBoldFont, totalBoldFont, true);

        document.add(summaryTable);
    }

    private void addNotesSection(
            Document document,
            Shipment shipment,
            CompanySettings settings,
            Font sectionHeadingFont,
            Font valueFont,
            Font labelFont
    ) throws DocumentException {
        String deliveryNote = trimOrNull(shipment.getDeliveryNote());
        String invoiceNotes = settings != null ? trimOrNull(settings.getInvoiceNotes()) : null;

        if (!hasText(deliveryNote) && !hasText(invoiceNotes)) {
            return;
        }

        PdfPTable notesBox = new PdfPTable(1);
        notesBox.setWidthPercentage(100);
        notesBox.setSpacingBefore(4f);

        PdfPCell cell = new PdfPCell();
        cell.setBorder(Rectangle.TOP);
        cell.setBorderWidthTop(0.6f);
        cell.setBorderColorTop(RULE_LIGHT);
        cell.setPaddingTop(8f);

        Paragraph title = new Paragraph("Qeydlər", sectionHeadingFont);
        title.setSpacingAfter(4f);
        cell.addElement(title);

        if (hasText(deliveryNote)) {
            cell.addElement(buildKeyValueLine("Çatdırılma qeydi: ", deliveryNote, labelFont, valueFont));
        }
        if (hasText(invoiceNotes)) {
            Paragraph stdNote = new Paragraph(invoiceNotes, valueFont);
            stdNote.setSpacingBefore(hasText(deliveryNote) ? 3f : 0f);
            cell.addElement(stdNote);
        }

        notesBox.addCell(cell);
        document.add(notesBox);
    }

    private PdfPTable buildSectionHeading(String text, Font font) {
        PdfPTable tbl = new PdfPTable(1);
        tbl.setWidthPercentage(100);
        PdfPCell c = new PdfPCell(new Phrase(text, font));
        c.setBorder(Rectangle.BOTTOM);
        c.setBorderWidthBottom(0.7f);
        c.setBorderColorBottom(RULE_LIGHT);
        c.setPaddingBottom(4f);
        c.setPaddingLeft(0f);
        tbl.addCell(c);
        return tbl;
    }

    private Paragraph buildKeyValueLine(String label, String value, Font labelFont, Font valueFont) {
        Paragraph p = new Paragraph();
        p.setSpacingBefore(2f);
        p.add(new Phrase(label, labelFont));
        p.add(new Phrase(value, valueFont));
        return p;
    }

    private void addMetaRow(PdfPTable table, String label, String value, Font labelFont, Font valueFont) {
        PdfPCell lCell = new PdfPCell(new Phrase(label, labelFont));
        lCell.setBorder(Rectangle.NO_BORDER);
        lCell.setPaddingTop(1.8f);
        lCell.setPaddingBottom(1.8f);
        lCell.setPaddingRight(4f);
        lCell.setHorizontalAlignment(Element.ALIGN_RIGHT);
        table.addCell(lCell);

        PdfPCell vCell = new PdfPCell(new Phrase(value, valueFont));
        vCell.setBorder(Rectangle.NO_BORDER);
        vCell.setPaddingTop(1.8f);
        vCell.setPaddingBottom(1.8f);
        vCell.setPaddingLeft(4f);
        vCell.setHorizontalAlignment(Element.ALIGN_LEFT);
        table.addCell(vCell);
    }

    private void addServiceHeaderCell(PdfPTable table, String text, int align, Font font) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font));
        cell.setBackgroundColor(TABLE_HEADER_BG);
        cell.setHorizontalAlignment(align);
        cell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        cell.setBorder(Rectangle.TOP | Rectangle.BOTTOM);
        cell.setBorderWidthTop(1.0f);
        cell.setBorderWidthBottom(1.0f);
        cell.setBorderColorTop(RULE_DARK);
        cell.setBorderColorBottom(RULE_DARK);
        cell.setPaddingTop(7f);
        cell.setPaddingBottom(7f);
        cell.setPaddingLeft(6f);
        cell.setPaddingRight(6f);
        table.addCell(cell);
    }

    private void addServiceDataRow(
            PdfPTable table,
            int index,
            String qtyText,
            String description,
            String subText,
            String unitPrice,
            String amount,
            Font cellFont,
            Font mutedFont
    ) {
        Color bg = (index % 2 == 1) ? ROW_WHITE : ROW_ZEBRA_BG;

        table.addCell(createServiceBodyCell(String.valueOf(index), Element.ALIGN_CENTER, bg, cellFont));
        table.addCell(createServiceBodyCell(qtyText, Element.ALIGN_LEFT, bg, cellFont));

        PdfPCell descCell = new PdfPCell();
        descCell.setBackgroundColor(bg);
        descCell.setBorder(Rectangle.BOTTOM);
        descCell.setBorderWidthBottom(0.5f);
        descCell.setBorderColorBottom(RULE_LIGHT);
        descCell.setPaddingTop(6.5f);
        descCell.setPaddingBottom(6.5f);
        descCell.setPaddingLeft(6f);
        descCell.setPaddingRight(6f);
        descCell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        descCell.addElement(new Paragraph(description, cellFont));
        if (hasText(subText)) {
            Paragraph sub = new Paragraph(subText, mutedFont);
            sub.setSpacingBefore(1.5f);
            descCell.addElement(sub);
        }
        table.addCell(descCell);

        table.addCell(createServiceBodyCell(unitPrice, Element.ALIGN_RIGHT, bg, cellFont));
        table.addCell(createServiceBodyCell(amount, Element.ALIGN_RIGHT, bg, cellFont));
    }

    private PdfPCell createServiceBodyCell(String text, int align, Color bg, Font font) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font));
        cell.setBackgroundColor(bg);
        cell.setHorizontalAlignment(align);
        cell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        cell.setBorder(Rectangle.BOTTOM);
        cell.setBorderWidthBottom(0.5f);
        cell.setBorderColorBottom(RULE_LIGHT);
        cell.setPaddingTop(6.5f);
        cell.setPaddingBottom(6.5f);
        cell.setPaddingLeft(6f);
        cell.setPaddingRight(6f);
        return cell;
    }

    private void addSummaryRow(
            PdfPTable table,
            String label,
            String value,
            Font labelFont,
            Font valueFont,
            boolean isTotalRow
    ) {
        PdfPCell lCell = new PdfPCell(new Phrase(label, labelFont));
        lCell.setHorizontalAlignment(Element.ALIGN_LEFT);
        lCell.setBorder(isTotalRow ? Rectangle.TOP : Rectangle.NO_BORDER);
        if (isTotalRow) {
            lCell.setBorderWidthTop(1.0f);
            lCell.setBorderColorTop(RULE_DARK);
            lCell.setBackgroundColor(ROW_ZEBRA_BG);
            lCell.setPaddingTop(6f);
            lCell.setPaddingBottom(6f);
            lCell.setPaddingLeft(4f);
        } else {
            lCell.setPaddingTop(3.5f);
            lCell.setPaddingBottom(3.5f);
        }
        table.addCell(lCell);

        PdfPCell vCell = new PdfPCell(new Phrase(value, valueFont));
        vCell.setHorizontalAlignment(Element.ALIGN_RIGHT);
        vCell.setBorder(isTotalRow ? Rectangle.TOP : Rectangle.NO_BORDER);
        if (isTotalRow) {
            vCell.setBorderWidthTop(1.0f);
            vCell.setBorderColorTop(RULE_DARK);
            vCell.setBackgroundColor(ROW_ZEBRA_BG);
            vCell.setPaddingTop(6f);
            vCell.setPaddingBottom(6f);
            vCell.setPaddingRight(4f);
        } else {
            vCell.setPaddingTop(3.5f);
            vCell.setPaddingBottom(3.5f);
        }
        table.addCell(vCell);
    }

    private Image tryLoadCompanyLogoImage(CompanySettings settings) {
        if (settings == null || !hasText(settings.getLogoPath())) {
            return null;
        }
        byte[] bytes = companyLogoStorageService.loadBytesOrNull(settings.getLogoPath());
        if (bytes == null || bytes.length == 0) {
            return null;
        }
        try {
            return Image.getInstance(bytes);
        } catch (Exception e) {
            log.warn("Şirkət loqosu PDF-ə əlavə edilə bilmədi (avtomatik emblem istifadə olunacaq): {}", e.getMessage());
            return null;
        }
    }

    static String extractInitials(String companyName) {
        if (!hasText(companyName)) {
            return "LT";
        }
        String[] words = companyName.trim().split("\\s+");
        if (words.length >= 2) {
            StringBuilder sb = new StringBuilder();
            for (String w : words) {
                String letters = w.replaceAll("[^\\p{L}\\p{N}]", "");
                if (!letters.isEmpty()) {
                    sb.append(letters.substring(0, 1).toUpperCase(Locale.ROOT));
                    if (sb.length() == 2) {
                        break;
                    }
                }
            }
            if (sb.length() > 0) {
                return sb.toString();
            }
        }
        String single = companyName.replaceAll("[^\\p{L}\\p{N}]", "");
        if (single.length() >= 2) {
            return single.substring(0, 2).toUpperCase(Locale.ROOT);
        }
        return single.isEmpty() ? "LT" : single.toUpperCase(Locale.ROOT);
    }

    static String extractShortBrandName(String companyName) {
        if (!hasText(companyName)) {
            return "LOGISTIKA";
        }
        String firstWord = companyName.trim().split("\\s+")[0];
        String upper = firstWord.toUpperCase(Locale.ROOT);
        return upper.length() > 12 ? upper.substring(0, 12) : upper;
    }

    private BaseFont resolveBaseFont(List<String> ttfPaths, String fallback) {
        for (String path : ttfPaths) {
            File fontFile = new File(path);
            if (fontFile.exists() && fontFile.canRead()) {
                try {
                    return BaseFont.createFont(path, BaseFont.IDENTITY_H, BaseFont.EMBEDDED);
                } catch (Exception e) {
                    log.debug("Unicode şrift yüklənə bilmədi ({}): {}", path, e.getMessage());
                }
            }
        }
        try {
            return BaseFont.createFont(fallback, BaseFont.CP1252, BaseFont.NOT_EMBEDDED);
        } catch (Exception e) {
            return FontFactory.getFont(fallback, 10).getBaseFont();
        }
    }

    private Font createFont(BaseFont baseFont, float size, Color color) {
        return new Font(baseFont, size, Font.NORMAL, color);
    }

    private BigDecimal toMoney(BigDecimal val) {
        return (val != null ? val : BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
    }

    private String formatMoney(BigDecimal val, String currency) {
        return toMoney(val).toPlainString() + " " + currency;
    }

    private String formatNumber(Double val) {
        return BigDecimal.valueOf(val != null ? val : 0.0).setScale(2, RoundingMode.HALF_UP).toPlainString();
    }

    private String safe(String val) {
        return hasText(val) ? val.trim() : "-";
    }

    private static boolean hasText(String val) {
        return val != null && !val.isBlank();
    }

    private static String trimOrNull(String val) {
        return hasText(val) ? val.trim() : null;
    }

    private static String firstNonBlank(String a, String b) {
        if (hasText(a)) return a.trim();
        if (hasText(b)) return b.trim();
        return null;
    }

    /**
     * Səhifə altlığı: nazik üfüqi xətt, mərkəzdə şirkət adı, sağ küncdə "1 / 1" səhifə nömrəsi.
     */
    private static class CorporateInvoiceFooter extends PdfPageEventHelper {
        private final String companyName;
        private final Font footerFont;
        private PdfTemplate totalPagesTemplate;
        private int totalPages = 0;

        CorporateInvoiceFooter(String companyName, Font footerFont) {
            this.companyName = companyName;
            this.footerFont = footerFont;
        }

        @Override
        public void onOpenDocument(PdfWriter writer, Document document) {
            totalPagesTemplate = writer.getDirectContent().createTemplate(24f, 14f);
        }

        @Override
        public void onEndPage(PdfWriter writer, Document document) {
            totalPages = Math.max(totalPages, writer.getPageNumber());
            PdfContentByte cb = writer.getDirectContent();
            float left = document.leftMargin();
            float right = document.getPageSize().getWidth() - document.rightMargin();
            float lineY = 36f;
            float textY = 24f;

            // Nazik üfüqi xətt
            cb.saveState();
            cb.setLineWidth(0.6f);
            cb.setColorStroke(RULE_LIGHT);
            cb.moveTo(left, lineY);
            cb.lineTo(right, lineY);
            cb.stroke();
            cb.restoreState();

            // Mərkəzdə şirkət adı
            ColumnText.showTextAligned(
                    cb,
                    Element.ALIGN_CENTER,
                    new Phrase(companyName, footerFont),
                    (left + right) / 2f,
                    textY,
                    0
            );

            // Sağ küncdə "1 / 1"
            String pagePrefix = writer.getPageNumber() + " / ";
            float totalReserve = 12f;
            float xPrefixRight = right - totalReserve;

            ColumnText.showTextAligned(
                    cb,
                    Element.ALIGN_RIGHT,
                    new Phrase(pagePrefix, footerFont),
                    xPrefixRight,
                    textY,
                    0
            );
            cb.addTemplate(totalPagesTemplate, xPrefixRight + 1f, textY - 1.5f);
        }

        @Override
        public void onCloseDocument(PdfWriter writer, Document document) {
            String total = String.valueOf(Math.max(1, totalPages));
            ColumnText.showTextAligned(
                    totalPagesTemplate,
                    Element.ALIGN_LEFT,
                    new Phrase(total, footerFont),
                    0f,
                    1.5f,
                    0
            );
        }
    }
}
