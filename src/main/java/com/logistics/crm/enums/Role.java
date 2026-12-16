package com.logistics.crm.enums;

public enum Role {
    ADMIN("Administrator"),
    DISPATCHER("Dispetçer"),
    DRIVER("Sürücü"),
    CUSTOMER("Müştəri");

    private final String displayName;

    Role(String displayName) {
        this.displayName = displayName;
    }

    public String getDisplayName() {
        return displayName;
    }
}