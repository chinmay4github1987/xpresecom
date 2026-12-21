package com.xpresecom.platform

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class IdsTest {
    @Test
    fun `uuidV7 has version 7, RFC variant and embeds the timestamp`() {
        val clock = Clock.fixed(Instant.parse("2026-12-21T06:00:00Z"), ZoneOffset.UTC)
        val id = Ids.uuidV7(clock)
        assertEquals(7, id.version())
        assertEquals(2, id.variant())
        assertEquals(clock.millis(), id.mostSignificantBits ushr 16)
    }

    @Test
    fun `ids created later sort later`() {
        val early = Ids.uuidV7(Clock.fixed(Instant.parse("2026-01-01T00:00:00Z"), ZoneOffset.UTC))
        val late = Ids.uuidV7(Clock.fixed(Instant.parse("2026-01-01T00:00:01Z"), ZoneOffset.UTC))
        assertTrue(early.toString() < late.toString())
    }
}
