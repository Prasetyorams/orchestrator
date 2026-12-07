package com.openorchestrator.model;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** Urutan simpan dan pembacaan peran seseorang (V35). */
class RoleNamesTest {

    @Test
    @DisplayName("Administrator di depan, sisanya sesuai urutan diminta, tanpa duplikat")
    void orderedPutsAdministratorFirst() {
        assertEquals(List.of("Administrator", "Auditor", "Robot"),
                RoleNames.ordered(List.of("Auditor", "Robot", "Administrator", "Auditor")));
        assertEquals(List.of("Robot", "Auditor"), RoleNames.ordered(List.of("Robot", "Auditor")));
        assertEquals(List.of(), RoleNames.ordered(List.of()));
    }

    @Test
    @DisplayName("larik dari basis data, daftar, atau satu peran lama")
    void listOfReadsEveryShape() {
        assertEquals(List.of("Administrator", "Auditor"),
                RoleNames.listOf(new String[] {"Administrator", "Auditor"}, "Administrator"));
        assertEquals(List.of("Robot"), RoleNames.listOf(List.of("Robot"), null));
        assertEquals(List.of("Auditor"), RoleNames.listOf(null, "Auditor"));
        assertEquals(List.of(), RoleNames.listOf(null, null));
    }
}
