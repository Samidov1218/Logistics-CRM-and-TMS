package com.logistics.crm.enums;

import lombok.Getter;

@Getter
public enum QuoteRottingStatus {
    FRESH("Aktual"),
    WARNING("Diqqət (24-48 saat)"),
    ROTTING("Paslanıb (48+ saat)");

    private final String displayName;

    QuoteRottingStatus(String displayName) {
        this.displayName = displayName;
    }
}
