package com.logistics.crm.enums;

import lombok.Getter;

@Getter
public enum QuoteStage {
    NEW_INQUIRY("Yeni Sorğu", 15),
    QUOTED("Təklif Göndərildi", 40),
    NEGOTIATION("Danışıqlar", 70),
    WON("Qazanıldı", 100),
    LOST("İtirildi", 0);

    private final String displayName;
    private final int defaultProbability;

    QuoteStage(String displayName, int defaultProbability) {
        this.displayName = displayName;
        this.defaultProbability = defaultProbability;
    }

    public boolean isActive() {
        return this == NEW_INQUIRY || this == QUOTED || this == NEGOTIATION;
    }
}
