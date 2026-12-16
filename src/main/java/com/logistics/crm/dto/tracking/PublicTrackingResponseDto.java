package com.logistics.crm.dto.tracking;

import lombok.Builder;
import lombok.Data;

import java.time.LocalDateTime;
import java.util.List;

@Data
@Builder
public class PublicTrackingResponseDto {
    private String trackingNumber;
    private String carrierCompanyName;
    private String origin;
    private String destination;
    private String status;
    private String statusDisplayName;
    private Boolean isInternational;
    private LocalDateTime deliveredAt;
    private String receiverName;
    private List<PublicTrackingEventDto> history;

    @Data
    @Builder
    public static class PublicTrackingEventDto {
        private String status;
        private String statusDisplayName;
        private String description;
        private LocalDateTime timestamp;
    }
}
