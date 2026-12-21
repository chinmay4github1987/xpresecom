package com.xpresecom.identity

import com.xpresecom.identity.application.AuthService
import com.xpresecom.identity.application.EmailTakenException
import com.xpresecom.identity.application.InvalidAccessTokenException
import com.xpresecom.identity.application.InvalidCredentialsException
import com.xpresecom.identity.application.InvalidRefreshTokenException
import com.xpresecom.identity.application.IssuedAccessToken
import com.xpresecom.identity.application.Registration
import com.xpresecom.identity.application.TokenIssuer
import com.xpresecom.identity.domain.RefreshToken
import com.xpresecom.identity.domain.User
import com.xpresecom.identity.domain.UserStatus
import com.xpresecom.identity.infrastructure.RefreshTokenRepository
import com.xpresecom.identity.infrastructure.UserRepository
import com.xpresecom.platform.outbox.OutboxWriter
import io.mockk.every
import io.mockk.mockk
import io.mockk.slot
import io.mockk.verify
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.security.crypto.password.PasswordEncoder
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.Optional
import java.util.UUID

class AuthServiceTest {
    private val now = Instant.parse("2026-12-21T06:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val users = mockk<UserRepository>(relaxed = true)
    private val tokens = mockk<RefreshTokenRepository>(relaxed = true)
    private val outbox = mockk<OutboxWriter>(relaxed = true)
    private val issuer = mockk<TokenIssuer>()
    private val passwords = object : PasswordEncoder {
        override fun encode(raw: CharSequence?) = "hashed:$raw"
        override fun matches(raw: CharSequence?, encoded: String?) = encoded == "hashed:$raw"
    }
    private lateinit var service: AuthService

    private val user = User(UUID.randomUUID(), "asha@example.in", null, "Asha", "hashed:correct-horse-battery")

    @BeforeEach
    fun setUp() {
        every { issuer.accessToken(any()) } returns IssuedAccessToken("access", 900)
        every { issuer.newRefreshTokenValue() } returnsMany listOf("refresh-1", "refresh-2", "refresh-3")
        every { users.save(any()) } answers { firstArg() }
        every { tokens.save(any()) } answers { firstArg() }
        service = AuthService(users, tokens, passwords, issuer, outbox, clock, Duration.ofDays(30))
    }

    @Test
    fun `register normalises email, hashes password, emits event and issues tokens`() {
        every { users.existsByEmail("asha@example.in") } returns false
        val saved = slot<User>()
        every { users.save(capture(saved)) } answers { saved.captured }

        val pair = service.register(Registration("  Asha@Example.IN ", null, "correct-horse-battery", "Asha"))

        assertEquals("asha@example.in", saved.captured.email)
        assertEquals("hashed:correct-horse-battery", saved.captured.passwordHash)
        assertEquals("refresh-1", pair.refreshToken)
        verify { outbox.append("identity.user", "UserRegistered", saved.captured.id.toString(), any()) }
    }

    @Test
    fun `register rejects a taken email`() {
        every { users.existsByEmail(any()) } returns true
        assertThrows<EmailTakenException> { service.register(Registration("asha@example.in", null, "correct-horse-battery", "Asha")) }
    }

    @Test
    fun `login fails the same way for unknown email and wrong password`() {
        every { users.findByEmail("nobody@example.in") } returns null
        every { users.findByEmail("asha@example.in") } returns user
        assertThrows<InvalidCredentialsException> { service.login("nobody@example.in", "whatever-123") }
        assertThrows<InvalidCredentialsException> { service.login("asha@example.in", "wrong-password") }
    }

    @Test
    fun `refresh rotates the token within the same family`() {
        val family = UUID.randomUUID()
        val stored = RefreshToken(UUID.randomUUID(), user.id, family, TokenIssuer.hash("old"), now.plusSeconds(3600))
        every { tokens.findByTokenHash(TokenIssuer.hash("old")) } returns stored
        every { users.findById(user.id) } returns Optional.of(user)
        val saved = slot<RefreshToken>()
        every { tokens.save(capture(saved)) } answers { saved.captured }

        val pair = service.refresh("old")

        assertNotNull(stored.usedAt)
        assertEquals(family, saved.captured.familyId)
        assertEquals(TokenIssuer.hash(pair.refreshToken), saved.captured.tokenHash)
    }

    @Test
    fun `reusing a rotated token revokes the whole family`() {
        val family = UUID.randomUUID()
        val used = RefreshToken(UUID.randomUUID(), user.id, family, TokenIssuer.hash("leaked"), now.plusSeconds(3600), usedAt = now.minusSeconds(60))
        every { tokens.findByTokenHash(TokenIssuer.hash("leaked")) } returns used

        assertThrows<InvalidRefreshTokenException> { service.refresh("leaked") }
        verify { tokens.revokeFamily(family, now) }
    }

    @Test
    fun `expired refresh token is rejected`() {
        val expired = RefreshToken(UUID.randomUUID(), user.id, UUID.randomUUID(), TokenIssuer.hash("old"), now.minusSeconds(1))
        every { tokens.findByTokenHash(TokenIssuer.hash("old")) } returns expired
        assertThrows<InvalidRefreshTokenException> { service.refresh("old") }
    }

    @Test
    fun `profile returns an active user and rejects missing or locked ones`() {
        every { users.findById(user.id) } returns Optional.of(user)
        assertEquals("asha@example.in", service.profile(user.id).email)

        every { users.findById(user.id) } returns Optional.empty()
        assertThrows<InvalidAccessTokenException> { service.profile(user.id) }

        user.status = UserStatus.LOCKED
        every { users.findById(user.id) } returns Optional.of(user)
        assertThrows<InvalidAccessTokenException> { service.profile(user.id) }
    }
}
