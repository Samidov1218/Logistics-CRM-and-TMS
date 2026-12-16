package com.logistics.crm.enums;

public enum TachographSessionType {
    DRIVING("Sürüş"),
    REST("İstirahət");

    private final String displayName;

    TachographSessionType(String displayName) {
        this.displayName = displayName;
    }

    public String getDisplayName() {
        return displayName;
    }
}
