package com.xpresecom.identity

import com.xpresecom.identity.application.OtpRateLimitedException
import com.xpresecom.identity.application.OtpSender
import com.xpresecom.identity.application.PhoneVerificationService
import com.xpresecom.identity.domain.OtpChallenge
import com.xpresecom.identity.domain.User
import com.xpresecom.identity.infrastructure.OtpChallengeRepository
import com.xpresecom.identity.infrastructure.UserRepository
import com.xpresecom.platform.FieldValidationException
import io.mockk.every
import io.mockk.mockk
import io.mockk.slot
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.Optional
import java.util.UUID

class PhoneVerificationServiceTest {
    private var now = Instant.parse("2026-12-21T06:00:00Z")
    private val clock = object : Clock() {
        override fun getZone() = ZoneOffset.UTC
        override fun withZone(zone: java.time.ZoneId?) = this
        override fun instant() = now
    }
    private val users = mockk<UserRepository>()
    private val challenges = mockk<OtpChallengeRepository>()
    private val sent = mutableListOf<Pair<String, String>>()
    private val service = PhoneVerificationService(users, challenges, OtpSender { p, c -> sent += p to c }, clock)
    private val user = User(UUID.randomUUID(), "asha@example.in", null, "Asha", "hash")
    private val saved = slot<OtpChallenge>()

    init {
        every { users.findById(user.id) } returns Optional.of(user)
        every { challenges.countByUserIdAndPurposeAndCreatedAtAfter(any(), any(), any()) } returns 0
        every { challenges.findFirstByUserIdAndPurposeOrderByCreatedAtDesc(any(), any()) } answers { if (saved.isCaptured) saved.captured else null }
        every { challenges.save(capture(saved)) } answers { firstArg() }
    }

    @Test
    fun `Indian numbers are normalised and junk is refused`() {
        assertEquals("+919876543210", PhoneVerificationService.normalisePhone("98765 43210"))
        assertEquals("+919876543210", PhoneVerificationService.normalisePhone("09876543210"))
        assertEquals("+919876543210", PhoneVerificationService.normalisePhone("+91-98765-43210"))
        assertEquals("+14155550123", PhoneVerificationService.normalisePhone("+1 415 555 0123"))
        assertNull(PhoneVerificationService.normalisePhone("12345"))
        assertNull(PhoneVerificationService.normalisePhone("5876543210")) // Indian mobiles start 6-9
        assertNull(PhoneVerificationService.normalisePhone("98765abc10"))
    }

    @Test
    fun `a code is sent, stored only as a hash, and verifies the phone`() {
        service.requestCode(user.id, "9876543210")
        val (phone, code) = sent.single()
        assertEquals("+919876543210", phone)
        assert(!saved.captured.codeHash.contains(code))

        service.verify(user.id, "9876543210", code)
        assertEquals("+919876543210", user.phone)
        assertNotNull(user.phoneVerifiedAt)
        assertEquals("+919876543210", service.verifiedPhone(user.id))
    }

    @Test
    fun `wrong codes count down and lock, expired codes fail`() {
        service.requestCode(user.id, "9876543210")
        val code = sent.single().second
        val wrong = if (code == "000000") "111111" else "000000"
        repeat(5) { i ->
            val e = assertThrows<FieldValidationException> { service.verify(user.id, "9876543210", wrong) }
            if (i == 0) assertEquals("That code is incorrect. 4 tries left.", e.fieldErrors["code"])
        }
        assertThrows<OtpRateLimitedException> { service.verify(user.id, "9876543210", code) }
        assertNull(user.phoneVerifiedAt)

        now = now.plusSeconds(60)
        service.requestCode(user.id, "9876543210")
        now = now.plusSeconds(11 * 60)
        val e = assertThrows<FieldValidationException> { service.verify(user.id, "9876543210", sent.last().second) }
        assertEquals("This code has expired. Ask for a new one.", e.fieldErrors["code"])
    }

    @Test
    fun `codes can't be requested back to back or more than five an hour`() {
        service.requestCode(user.id, "9876543210")
        assertThrows<OtpRateLimitedException> { service.requestCode(user.id, "9876543210") }
        now = now.plusSeconds(31)
        every { challenges.countByUserIdAndPurposeAndCreatedAtAfter(any(), any(), any()) } returns 5
        assertThrows<OtpRateLimitedException> { service.requestCode(user.id, "9876543210") }
    }

    @Test
    fun `a code for one number doesn't verify another`() {
        service.requestCode(user.id, "9876543210")
        assertThrows<FieldValidationException> { service.verify(user.id, "9123456789", sent.single().second) }
    }
}
