package com.logistics.crm.dto.quote;

import com.logistics.crm.enums.QuoteRottingStatus;
import com.logistics.crm.enums.QuoteStage;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SalesQuoteResponseDto {
    private Long id;
    private String quoteNumber;

    private Long customerId;
    private String customerCompanyName;
    private String customerFullName;

    private String prospectCompanyName;
    private String prospectContactName;
    private String prospectPhone;
    private String prospectEmail;

    private String origin;
    private String destination;
    private Double originLatitude;
    private Double originLongitude;
    private Double latitude;
    private Double longitude;
    private Double weight;
    private Boolean isInternational;
    private String priority;
    private String priorityDisplayName;

    private BigDecimal estimatedRevenue;
    private BigDecimal estimatedCost;
    private BigDecimal estimatedProfit;
    private BigDecimal weightedRevenue;
    private String currency;

    private Integer winProbability;
    private QuoteStage stage;
    private String stageDisplayName;
    private LocalDateTime stageUpdatedAt;

    private QuoteRottingStatus rottingStatus;
    private String rottingStatusDisplayName;
    private long hoursInCurrentStage;

    private LocalDate expectedCloseDate;
    private String notes;
    private String lostReason;
    private Long convertedShipmentId;

    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
