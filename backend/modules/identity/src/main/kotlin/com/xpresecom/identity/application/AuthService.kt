package com.xpresecom.identity.application

import com.xpresecom.identity.api.IdentityEvents
import com.xpresecom.identity.domain.RefreshToken
import com.xpresecom.identity.domain.Role
import com.xpresecom.identity.domain.User
import com.xpresecom.identity.domain.UserStatus
import com.xpresecom.identity.infrastructure.RefreshTokenRepository
import com.xpresecom.identity.infrastructure.UserRepository
import com.xpresecom.platform.DomainException
import com.xpresecom.platform.Ids
import com.xpresecom.platform.outbox.OutboxWriter
import org.springframework.beans.factory.annotation.Value
import org.springframework.http.HttpStatus
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.util.UUID

data class TokenPair(val accessToken: String, val refreshToken: String, val expiresIn: Long, val tokenType: String = "Bearer")

data class Registration(val email: String, val phone: String?, val password: String, val fullName: String, val role: Role = Role.CUSTOMER)

class EmailTakenException : DomainException(HttpStatus.CONFLICT, "Email already registered", "An account with this email already exists.")
class InvalidCredentialsException : DomainException(HttpStatus.UNAUTHORIZED, "Unauthorized", "Email or password is incorrect.")
class InvalidRefreshTokenException : DomainException(HttpStatus.UNAUTHORIZED, "Unauthorized", "Refresh token is invalid or expired.")
class InvalidAccessTokenException : DomainException(HttpStatus.UNAUTHORIZED, "Unauthorized", "Your session is no longer valid. Sign in again.")

@Service
class AuthService(
    private val users: UserRepository,
    private val tokens: RefreshTokenRepository,
    private val passwords: PasswordEncoder,
    private val issuer: TokenIssuer,
    private val outbox: OutboxWriter,
    private val clock: Clock,
    @Value("\${xpresecom.security.refresh-token-ttl:P30D}") private val refreshTtl: Duration,
    /** Comma-separated emails that get the ADMIN role when they register or sign in (operations staff bootstrap). */
    @Value("\${xpresecom.security.admin-emails:}") adminEmails: String = "",
) {
    private val adminEmails = adminEmails.split(',').map { it.trim().lowercase() }.filter { it.isNotEmpty() }.toSet()

    // Used so a login for an unknown email costs the same as a wrong password.
    private val dummyHash by lazy { passwords.encode("timing-equaliser-not-a-password") }

    @Transactional
    fun register(cmd: Registration): TokenPair {
        val email = normalise(cmd.email)
        if (users.existsByEmail(email)) throw EmailTakenException()
        val user = users.save(
            User(id = Ids.uuidV7(clock), email = email, phone = cmd.phone, fullName = cmd.fullName.trim(),
                passwordHash = passwords.encode(cmd.password)!!, roles = mutableSetOf(cmd.role))
        )
        grantBootstrapRoles(user)
        outbox.append(IdentityEvents.TOPIC, IdentityEvents.USER_REGISTERED, user.id.toString(),
            mapOf("userId" to user.id.toString(), "roles" to user.roles.map { it.name }))
        return issue(user, familyId = Ids.uuidV7(clock))
    }

    @Transactional
    fun login(email: String, password: String): TokenPair {
        val user = users.findByEmail(normalise(email))
        if (user == null) {
            passwords.matches(password, dummyHash)
            throw InvalidCredentialsException()
        }
        if (user.status != UserStatus.ACTIVE || !passwords.matches(password, user.passwordHash)) throw InvalidCredentialsException()
        grantBootstrapRoles(user)
        return issue(user, familyId = Ids.uuidV7(clock))
    }

    /**
     * Rotation with reuse detection: a refresh token works once. Presenting one that was
     * already used or revoked means it leaked, so the whole family is revoked.
     */
    @Transactional(noRollbackFor = [InvalidRefreshTokenException::class])
    fun refresh(refreshToken: String): TokenPair {
        val now = clock.instant()
        val stored = tokens.findByTokenHash(TokenIssuer.hash(refreshToken)) ?: throw InvalidRefreshTokenException()
        if (stored.usedAt != null || stored.revokedAt != null) {
            tokens.revokeFamily(stored.familyId, now)
            throw InvalidRefreshTokenException()
        }
        if (!now.isBefore(stored.expiresAt)) throw InvalidRefreshTokenException()
        val user = users.findById(stored.userId).orElseThrow { InvalidRefreshTokenException() }
        if (user.status != UserStatus.ACTIVE) {
            tokens.revokeFamily(stored.familyId, now)
            throw InvalidRefreshTokenException()
        }
        stored.usedAt = now
        return issue(user, stored.familyId)
    }

    /** A valid token for a user that no longer exists or is not active is treated as unauthenticated. */
    @Transactional(readOnly = true)
    fun profile(userId: UUID): User =
        users.findById(userId).filter { it.status == UserStatus.ACTIVE }.orElseThrow { InvalidAccessTokenException() }

    @Transactional
    fun logout(refreshToken: String) {
        tokens.findByTokenHash(TokenIssuer.hash(refreshToken))?.let { tokens.revokeFamily(it.familyId, clock.instant()) }
    }

    private fun issue(user: User, familyId: UUID): TokenPair {
        val access = issuer.accessToken(user)
        val refreshValue = issuer.newRefreshTokenValue()
        val now = clock.instant()
        tokens.save(RefreshToken(Ids.uuidV7(clock), user.id, familyId, TokenIssuer.hash(refreshValue), now.plus(refreshTtl), now))
        return TokenPair(access.value, refreshValue, access.expiresIn)
    }

    private fun grantBootstrapRoles(user: User) {
        if (user.email in adminEmails) user.roles.add(Role.ADMIN)
    }

    private fun normalise(email: String) = email.trim().lowercase()
}
