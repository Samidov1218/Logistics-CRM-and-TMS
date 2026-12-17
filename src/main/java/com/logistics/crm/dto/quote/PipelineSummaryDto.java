package com.logistics.crm.dto.quote;

import com.logistics.crm.enums.QuoteStage;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PipelineSummaryDto {
    private long totalQuotes;
    private long activeQuotes;
    private long wonQuotes;
    private long lostQuotes;

    private BigDecimal totalPipelineValue;
    private BigDecimal weightedForecast;
    private BigDecimal wonRevenue;
    private String currency;

    private long warningCount;
    private long rottingCount;

    private List<StageSummaryDto> stages;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class StageSummaryDto {
        private QuoteStage stage;
        private String stageDisplayName;
        private long count;
        private BigDecimal totalValue;
        private BigDecimal weightedValue;
        private long warningCount;
        private long rottingCount;
    }
}
