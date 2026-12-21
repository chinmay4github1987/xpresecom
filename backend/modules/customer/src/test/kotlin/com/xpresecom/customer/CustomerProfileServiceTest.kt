package com.xpresecom.customer

import com.xpresecom.customer.application.CustomerProfileService
import com.xpresecom.customer.application.ProfileUpdate
import com.xpresecom.customer.domain.ClothingSize
import com.xpresecom.customer.domain.CustomerProfile
import com.xpresecom.customer.infrastructure.CustomerProfileRepository
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.Optional
import java.util.UUID

class CustomerProfileServiceTest {
    private val now = Instant.parse("2026-12-21T06:00:00Z")
    private val profiles = mockk<CustomerProfileRepository>()
    private val service = CustomerProfileService(profiles, Clock.fixed(now, ZoneOffset.UTC))
    private val userId = UUID.randomUUID()

    init {
        every { profiles.save(any()) } answers { firstArg() }
    }

    @Test
    fun `a customer without saved preferences gets an empty profile without writing one`() {
        every { profiles.findById(userId) } returns Optional.empty()
        val profile = service.get(userId)
        assertNull(profile.preferredSize)
        assertNull(profile.city)
        verify(exactly = 0) { profiles.save(any()) }
    }

    @Test
    fun `first update creates the profile and tidies the city`() {
        every { profiles.findById(userId) } returns Optional.empty()
        val saved = service.update(userId, ProfileUpdate(ClothingSize.M, "  Bengaluru   Urban "))
        assertEquals(userId, saved.userId)
        assertEquals(ClothingSize.M, saved.preferredSize)
        assertEquals("Bengaluru Urban", saved.city)
        assertEquals(now, saved.createdAt)
    }

    @Test
    fun `later updates change the existing profile and blank clears the city`() {
        val existing = CustomerProfile(userId, ClothingSize.S, "Pune", now.minusSeconds(60), now.minusSeconds(60), version = 3)
        every { profiles.findById(userId) } returns Optional.of(existing)
        val saved = service.update(userId, ProfileUpdate(null, "   "))
        assertSame(existing, saved)
        assertNull(saved.preferredSize)
        assertNull(saved.city)
        assertEquals(now, saved.updatedAt)
        assertEquals(now.minusSeconds(60), saved.createdAt)
    }
}
