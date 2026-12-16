package com.logistics.crm.enums;

public enum ShipmentType {
    DELIVERY("Çatdırılma"),
    PICKUP("Təhvil alma"),
    TASK("Tapşırıq");

    private final String displayName;

    ShipmentType(String displayName) {
        this.displayName = displayName;
    }

    public String getDisplayName() {
        return displayName;
    }
}