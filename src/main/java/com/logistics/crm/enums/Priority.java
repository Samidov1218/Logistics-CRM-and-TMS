package com.logistics.crm.enums;

import java.math.BigDecimal;

public enum Priority {
    LOW("Aşağı", "1.00"),
    NORMAL("Normal", "1.00"),
    HIGH("Yüksək", "1.20"),
    URGENT("Təcili", "1.50");

    private final String displayName;
    private final BigDecimal multiplier;

    Priority(String displayName, String multiplier) {
        this.displayName = displayName;
        this.multiplier = new BigDecimal(multiplier);
    }

    public String getDisplayName() { return displayName; }
    public BigDecimal getMultiplier() { return multiplier; }
}