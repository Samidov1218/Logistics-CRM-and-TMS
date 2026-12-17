package com.logistics.crm.enums;

import lombok.Getter;

@Getter
public enum CostAllocationMethod {
    BY_WEIGHT("Çəki üzrə (kq)"),
    BY_VOLUME("Həcm üzrə (m³)"),
    EQUAL("Bərabər bölgü");

    private final String displayName;

    CostAllocationMethod(String displayName) {
        this.displayName = displayName;
    }
}
