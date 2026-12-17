package com.logistics.crm.dto.company;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Şirkətin anbar koordinatları və dinamik tarif ayarları")
public class CompanySettingsDto {

    @NotBlank(message = "Anbar adı boş ola bilməz!")
    @Schema(example = "Bakı Mərkəzi Anbar")
    private String warehouseName;

    @NotNull(message = "Anbar enliyi (latitude) qeyd olunmalıdır!")
    @DecimalMin(value = "-90.0", message = "Latitude -90 ilə 90 arasında olmalıdır!")
    @DecimalMax(value = "90.0", message = "Latitude -90 ilə 90 arasında olmalıdır!")
    @Schema(example = "40.4150")
    private Double warehouseLatitude;

    @NotNull(message = "Anbar uzunluğu (longitude) qeyd olunmalıdır!")
    @DecimalMin(value = "-180.0", message = "Longitude -180 ilə 180 arasında olmalıdır!")
    @DecimalMax(value = "180.0", message = "Longitude -180 ilə 180 arasında olmalıdır!")
    @Schema(example = "49.8650")
    private Double warehouseLongitude;

    @NotNull(message = "Daxili km tarifi qeyd olunmalıdır!")
    @DecimalMin(value = "0.01", message = "Daxili km tarifi sıfırdan böyük olmalıdır!")
    @Schema(example = "1.20")
    private BigDecimal domesticTariffPerKm;

    @NotNull(message = "Beynəlxalq km tarifi qeyd olunmalıdır!")
    @DecimalMin(value = "0.01", message = "Beynəlxalq km tarifi sıfırdan böyük olmalıdır!")
    @Schema(example = "2.10")
    private BigDecimal internationalTariffPerKm;

    @NotNull(message = "Sabit beynəlxalq/gömrük rüsumu qeyd olunmalıdır (0 ola bilər)!")
    @DecimalMin(value = "0.00", message = "Sabit beynəlxalq rüsum mənfi ola bilməz!")
    @Schema(example = "50.00")
    private BigDecimal internationalFixedFee;

    @NotNull(message = "Yanacaq əlavəsi əmsalı qeyd olunmalıdır!")
    @DecimalMin(value = "0.00", message = "Yanacaq əlavəsi mənfi ola bilməz!")
    @DecimalMax(value = "1.00", message = "Yanacaq əlavəsi 1.00-dən (100%) böyük ola bilməz!")
    @Schema(example = "0.10")
    private BigDecimal fuelSurchargeRate;

    @NotNull(message = "Minimum ödəniş qeyd olunmalıdır!")
    @DecimalMin(value = "0.00", message = "Minimum ödəniş mənfi ola bilməz!")
    @Schema(example = "5.00")
    private BigDecimal minimumCharge;

    @NotNull(message = "Yol əmsalı (roadFactor) qeyd olunmalıdır!")
    @DecimalMin(value = "1.00", message = "Yol əmsalı ən azı 1.00 olmalıdır!")
    @Schema(example = "1.30")
    private BigDecimal roadFactor;

    @NotBlank(message = "Valyuta kodu boş ola bilməz!")
    @Pattern(regexp = "^[A-Za-z]{3}$", message = "Valyuta kodu 3 hərfdən ibarət olmalıdır (məs: AZN, EUR, USD)!")
    @Schema(example = "EUR")
    private String currency;

    @NotBlank(message = "Saat qurşağı boş ola bilməz!")
    @Schema(example = "Asia/Baku")
    private String timezone;

    @Size(max = 50, message = "Telefon nömrəsi maksimum 50 simvol ola bilər!")
    @Schema(example = "+994124001122")
    private String companyPhone;

    @Size(max = 150, message = "Email maksimum 150 simvol ola bilər!")
    @Schema(example = "billing@company.az")
    private String companyEmail;

    @Size(max = 150, message = "Vebsayt maksimum 150 simvol ola bilər!")
    @Schema(example = "https://company.az")
    private String companyWebsite;

    @Size(max = 64, message = "VÖEN maksimum 64 simvol ola bilər!")
    @Schema(example = "1400123456")
    private String taxId;

    @Size(max = 500, message = "Faktura qeydləri maksimum 500 simvol ola bilər!")
    @Schema(example = "Ödəniş 14 iş günü ərzində bank köçürməsi ilə həyata keçirilir.")
    private String invoiceNotes;

    @Size(max = 500, message = "Loqo yolu maksimum 500 simvol ola bilər!")
    @Schema(description = "Yüklənmiş şirkət loqosunun server yolu (POST /api/company/settings/logo ilə yenilənir)")
    private String logoPath;

    @Min(value = 0, message = "Ödənişsiz gözləmə müddəti mənfi ola bilməz!")
    @Schema(description = "Standart ödənişsiz boşdayanma müddəti (dəqiqə)", example = "120")
    private Integer defaultFreeWaitingMinutes;

    @DecimalMin(value = "0.00", message = "Saatlıq boşdayanma cəriməsi mənfi ola bilməz!")
    @Schema(description = "Standart saatlıq boşdayanma (demurrage) tarifi", example = "25.00")
    private BigDecimal defaultDetentionRatePerHour;
}
