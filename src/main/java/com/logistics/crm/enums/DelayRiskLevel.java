package com.logistics.crm.enums;

import lombok.Getter;

@Getter
public enum DelayRiskLevel {
    ON_TRACK("Vaxtında çatacaq"),
    AT_RISK("Risk altında"),
    WILL_BE_LATE("Gecikəcək"),
    NO_DEADLINE("Son vaxt yoxdur");

    private final String displayName;

    DelayRiskLevel(String displayName) {
        this.displayName = displayName;
    }
}
