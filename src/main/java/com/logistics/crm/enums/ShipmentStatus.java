package com.logistics.crm.enums;

import java.util.*;

public enum ShipmentStatus {
    PENDING("Gözləmədədir"),
    SCHEDULED("Planlaşdırıldı"),
    ON_ROUTE("Yoldadır"),
    TRANSIT("Tranzit ölkədən keçir"),
    AT_BORDER("Sərhəddədir"),
    CUSTOMS_CLEARANCE("Gömrük rəsmiləşdirməsindədir"),
    SERVICING("Xidmət göstərilir"),
    COMPLETED("Tamamlandı"),
    FAILED("Uğursuz oldu"),
    REJECTED("İmtina edildi"),
    CANCELLED("Ləğv edildi");

    private final String displayName;

    ShipmentStatus(String displayName) {
        this.displayName = displayName;
    }

    public String getDisplayName() {
        return displayName;
    }

    private static final Map<ShipmentStatus, Set<ShipmentStatus>> TRANSITIONS = new EnumMap<>(ShipmentStatus.class);

    static {
        TRANSITIONS.put(PENDING,           EnumSet.of(SCHEDULED, REJECTED, CANCELLED));
        TRANSITIONS.put(SCHEDULED,         EnumSet.of(ON_ROUTE, PENDING, CANCELLED));
        TRANSITIONS.put(ON_ROUTE,          EnumSet.of(TRANSIT, SERVICING, COMPLETED, FAILED));
        TRANSITIONS.put(TRANSIT,           EnumSet.of(AT_BORDER, ON_ROUTE, COMPLETED, FAILED));
        TRANSITIONS.put(AT_BORDER,         EnumSet.of(CUSTOMS_CLEARANCE, FAILED));
        TRANSITIONS.put(CUSTOMS_CLEARANCE, EnumSet.of(TRANSIT, ON_ROUTE, COMPLETED, FAILED));
        TRANSITIONS.put(SERVICING,         EnumSet.of(ON_ROUTE, COMPLETED, FAILED));
        TRANSITIONS.put(FAILED,            EnumSet.of(PENDING));
        TRANSITIONS.put(COMPLETED,         EnumSet.noneOf(ShipmentStatus.class));
        TRANSITIONS.put(REJECTED,          EnumSet.noneOf(ShipmentStatus.class));
        TRANSITIONS.put(CANCELLED,         EnumSet.noneOf(ShipmentStatus.class));
    }
    
    public static final Set<ShipmentStatus> ACTIVE = Collections.unmodifiableSet(
            EnumSet.of(SCHEDULED, ON_ROUTE, TRANSIT, AT_BORDER, CUSTOMS_CLEARANCE, SERVICING));

    public static final Set<ShipmentStatus> MOVING = Collections.unmodifiableSet(
            EnumSet.of(ON_ROUTE, TRANSIT));

    public boolean canTransitionTo(ShipmentStatus next) {
        return TRANSITIONS.get(this).contains(next);
    }

    public boolean isInternationalOnly() {
        return this == TRANSIT || this == AT_BORDER || this == CUSTOMS_CLEARANCE;
    }

    public List<ShipmentStatus> getAllowedTransitions(boolean isInternational) {
        return TRANSITIONS.getOrDefault(this, Collections.emptySet())
                .stream()
                .filter(next -> isInternational || !next.isInternationalOnly())
                .toList();
    }
}