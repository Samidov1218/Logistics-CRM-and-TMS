package com.logistics.crm.dto.meta;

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
public class EnumMetadataResponseDto {

    private List<StatusOption> statuses;
    private List<PriorityOption> priorities;
    private List<SimpleOption> shipmentTypes;
    private List<SimpleOption> roles;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class StatusOption {
        private String code;
        private String displayName;
        private boolean internationalOnly;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PriorityOption {
        private String code;
        private String displayName;
        private BigDecimal multiplier;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SimpleOption {
        private String code;
        private String displayName;
    }
}
