package com.logistics.crm.enums;

import lombok.Getter;

@Getter
public enum TripStatus {
    PLANNED("Planlaşdırıldı"),
    IN_TRANSIT("Yoldadır"),
    COMPLETED("Tamamlandı"),
    CANCELLED("Ləğv edildi");

    private final String displayName;

    TripStatus(String displayName) {
        this.displayName = displayName;
    }
}
