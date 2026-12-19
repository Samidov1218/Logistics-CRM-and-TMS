package com.logistics.crm.dto.quote;

import com.logistics.crm.enums.QuoteStage;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDate;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Satış borusu təklifi (Sales Quote) yaratmaq və ya yeniləmək üçün sorğu")
public class SalesQuoteRequestDto {

    @Schema(description = "Mövcud müştəri ID-si (opsional — yoxdursa prospectCompanyName doldurulmalıdır)")
    private Long customerId;

    @Size(max = 255)
    @Schema(example = "Xəzər Ticarət MMC")
    private String prospectCompanyName;

    @Size(max = 255)
    @Schema(example = "Kamran Əliyev")
    private String prospectContactName;

    @Size(max = 64)
    @Schema(example = "+994501234567")
    private String prospectPhone;

    @Email(message = "Düzgün e-poçt ünvanı daxil edin!")
    @Size(max = 255)
    @Schema(example = "kamran@xezer.az")
    private String prospectEmail;

    @NotBlank(message = "Çıxış nöqtəsi (origin) boş ola bilməz!")
    @Size(max = 255)
    @Schema(example = "Bakı, Liman")
    private String origin;

    @NotBlank(message = "Təyinat nöqtəsi (destination) boş ola bilməz!")
    @Size(max = 255)
    @Schema(example = "Tbilisi, Gürcüstan")
    private String destination;

    private Double originLatitude;
    private Double originLongitude;
    private Double latitude;
    private Double longitude;

    @NotNull(message = "Çəki qeyd olunmalıdır!")
    @Positive(message = "Çəki sıfırdan böyük olmalıdır!")
    @Schema(example = "1200.0")
    private Double weight;

    private Boolean isInternational;

    @Schema(example = "HIGH")
    private String priority;

    @DecimalMin(value = "0.00", message = "Təxmini gəlir mənfi ola bilməz!")
    @Schema(example = "2500.00")
    private BigDecimal estimatedRevenue;

    @DecimalMin(value = "0.00", message = "Təxmini xərc mənfi ola bilməz!")
    @Schema(example = "1700.00")
    private BigDecimal estimatedCost;

    @Min(value = 0, message = "Qazanma ehtimalı 0-100 aralığında olmalıdır!")
    @Max(value = 100, message = "Qazanma ehtimalı 0-100 aralığında olmalıdır!")
    @Schema(example = "40")
    private Integer winProbability;

    private QuoteStage stage;

    private LocalDate expectedCloseDate;

    @Size(max = 1000)
    private String notes;

    @Size(max = 500)
    private String lostReason;
}
