package com.xpresecom.identity.domain

import jakarta.persistence.CollectionTable
import jakarta.persistence.Column
import jakarta.persistence.ElementCollection
import jakarta.persistence.Entity
import jakarta.persistence.EnumType
import jakarta.persistence.Enumerated
import jakarta.persistence.FetchType
import jakarta.persistence.Id
import jakarta.persistence.JoinColumn
import jakarta.persistence.Table
import jakarta.persistence.Version
import java.time.Instant
import java.util.UUID

enum class Role { CUSTOMER, VENDOR_STAFF, ADMIN }

enum class UserStatus { ACTIVE, LOCKED, DELETED }

@Entity
@Table(name = "users", schema = "identity")
class User(
    @Id val id: UUID,
    @Column(nullable = false, unique = true) var email: String,
    var phone: String?,
    @Column(name = "full_name", nullable = false) var fullName: String,
    @Column(name = "password_hash", nullable = false) var passwordHash: String,
    @Enumerated(EnumType.STRING) @Column(nullable = false) var status: UserStatus = UserStatus.ACTIVE,
    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "user_roles", schema = "identity", joinColumns = [JoinColumn(name = "user_id")])
    @Enumerated(EnumType.STRING)
    @Column(name = "role", nullable = false)
    var roles: MutableSet<Role> = mutableSetOf(Role.CUSTOMER),
    @Column(name = "created_at", nullable = false) val createdAt: Instant = Instant.now(),
    @Column(name = "updated_at", nullable = false) var updatedAt: Instant = Instant.now(),
    @Version var version: Long = 0,
    /** Set when the current phone was confirmed with a one-time code; cleared if the phone changes. */
    @Column(name = "phone_verified_at") var phoneVerifiedAt: Instant? = null,
)

/**
 * Opaque, single-use refresh token. Only its SHA-256 hash is stored.
 * Every token in a login session shares a family; reusing a rotated token revokes the family.
 */
@Entity
@Table(name = "refresh_tokens", schema = "identity")
class RefreshToken(
    @Id val id: UUID,
    @Column(name = "user_id", nullable = false) val userId: UUID,
    @Column(name = "family_id", nullable = false) val familyId: UUID,
    @Column(name = "token_hash", nullable = false, unique = true) val tokenHash: String,
    @Column(name = "expires_at", nullable = false) val expiresAt: Instant,
    @Column(name = "created_at", nullable = false) val createdAt: Instant = Instant.now(),
    @Column(name = "used_at") var usedAt: Instant? = null,
    @Column(name = "revoked_at") var revokedAt: Instant? = null,
) {
    fun isActive(now: Instant): Boolean = usedAt == null && revokedAt == null && now.isBefore(expiresAt)
}

enum class OtpPurpose { PHONE_VERIFY }

/** A one-time code sent to [target]. Only a hash of the code is stored. */
@Entity
@Table(name = "otp_challenges", schema = "identity")
class OtpChallenge(
    @Id val id: UUID,
    @Column(name = "user_id", nullable = false) val userId: UUID,
    @Enumerated(EnumType.STRING) @Column(nullable = false) val purpose: OtpPurpose,
    @Column(nullable = false) val target: String,
    @Column(name = "code_hash", nullable = false) val codeHash: String,
    @Column(name = "expires_at", nullable = false) val expiresAt: Instant,
    @Column(nullable = false) var attempts: Int = 0,
    @Column(name = "consumed_at") var consumedAt: Instant? = null,
    @Column(name = "created_at", nullable = false) val createdAt: Instant,
)
