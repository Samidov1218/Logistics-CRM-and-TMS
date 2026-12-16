package com.logistics.crm.enums;

public enum TachographWarningLevel {
    OK("Norma daxilindədir"),
    WARNING("Limitə yaxınlaşır"),
    VIOLATION("AETR limiti aşılıb");

    private final String displayName;

    TachographWarningLevel(String displayName) {
        this.displayName = displayName;
    }

    public String getDisplayName() {
        return displayName;
    }
}
