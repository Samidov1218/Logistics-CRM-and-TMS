package com.logistics.crm.enums;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class ShipmentStatusTest {

    @Test
    void pendingTransitionsShouldMatchRules() {
        assertThat(ShipmentStatus.PENDING.canTransitionTo(ShipmentStatus.SCHEDULED)).isTrue();
        assertThat(ShipmentStatus.PENDING.canTransitionTo(ShipmentStatus.REJECTED)).isTrue();
        assertThat(ShipmentStatus.PENDING.canTransitionTo(ShipmentStatus.CANCELLED)).isTrue();

        assertThat(ShipmentStatus.PENDING.canTransitionTo(ShipmentStatus.ON_ROUTE)).isFalse();
        assertThat(ShipmentStatus.PENDING.canTransitionTo(ShipmentStatus.COMPLETED)).isFalse();
    }

    @Test
    void internationalFlowTransitionsShouldBeValid() {
        assertThat(ShipmentStatus.ON_ROUTE.canTransitionTo(ShipmentStatus.TRANSIT)).isTrue();
        assertThat(ShipmentStatus.TRANSIT.canTransitionTo(ShipmentStatus.AT_BORDER)).isTrue();
        assertThat(ShipmentStatus.AT_BORDER.canTransitionTo(ShipmentStatus.CUSTOMS_CLEARANCE)).isTrue();
        assertThat(ShipmentStatus.CUSTOMS_CLEARANCE.canTransitionTo(ShipmentStatus.ON_ROUTE)).isTrue();
        assertThat(ShipmentStatus.CUSTOMS_CLEARANCE.canTransitionTo(ShipmentStatus.COMPLETED)).isTrue();
    }

    @Test
    void terminalStatesShouldNotAllowAnyTransition() {
        for (ShipmentStatus target : ShipmentStatus.values()) {
            assertThat(ShipmentStatus.COMPLETED.canTransitionTo(target)).isFalse();
            assertThat(ShipmentStatus.REJECTED.canTransitionTo(target)).isFalse();
            assertThat(ShipmentStatus.CANCELLED.canTransitionTo(target)).isFalse();
        }
    }

    @Test
    void failedCanReturnOnlyToPending() {
        assertThat(ShipmentStatus.FAILED.canTransitionTo(ShipmentStatus.PENDING)).isTrue();
        assertThat(ShipmentStatus.FAILED.canTransitionTo(ShipmentStatus.COMPLETED)).isFalse();
        assertThat(ShipmentStatus.FAILED.canTransitionTo(ShipmentStatus.ON_ROUTE)).isFalse();
    }

    @Test
    void internationalOnlyFlagShouldIdentifyCorrectStatuses() {
        assertThat(ShipmentStatus.TRANSIT.isInternationalOnly()).isTrue();
        assertThat(ShipmentStatus.AT_BORDER.isInternationalOnly()).isTrue();
        assertThat(ShipmentStatus.CUSTOMS_CLEARANCE.isInternationalOnly()).isTrue();

        assertThat(ShipmentStatus.PENDING.isInternationalOnly()).isFalse();
        assertThat(ShipmentStatus.ON_ROUTE.isInternationalOnly()).isFalse();
        assertThat(ShipmentStatus.SERVICING.isInternationalOnly()).isFalse();
        assertThat(ShipmentStatus.COMPLETED.isInternationalOnly()).isFalse();
    }

    @Test
    void activeSetShouldContainAllInProgressStatuses() {
        assertThat(ShipmentStatus.ACTIVE).containsExactlyInAnyOrder(
                ShipmentStatus.SCHEDULED,
                ShipmentStatus.ON_ROUTE,
                ShipmentStatus.TRANSIT,
                ShipmentStatus.AT_BORDER,
                ShipmentStatus.CUSTOMS_CLEARANCE,
                ShipmentStatus.SERVICING
        );
    }
}
