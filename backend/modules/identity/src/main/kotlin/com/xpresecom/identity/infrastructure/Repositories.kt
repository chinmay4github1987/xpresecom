package com.xpresecom.identity.infrastructure

import com.xpresecom.identity.domain.OtpChallenge
import com.xpresecom.identity.domain.OtpPurpose
import com.xpresecom.identity.domain.RefreshToken
import com.xpresecom.identity.domain.User
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query
import java.time.Instant
import java.util.UUID

interface UserRepository : JpaRepository<User, UUID> {
    fun findByEmail(email: String): User?
    fun existsByEmail(email: String): Boolean
}

interface RefreshTokenRepository : JpaRepository<RefreshToken, UUID> {
    fun findByTokenHash(tokenHash: String): RefreshToken?

    @Modifying
    @Query("update RefreshToken t set t.revokedAt = :now where t.familyId = :familyId and t.revokedAt is null")
    fun revokeFamily(familyId: UUID, now: Instant): Int
}

interface OtpChallengeRepository : JpaRepository<OtpChallenge, UUID> {
    fun findFirstByUserIdAndPurposeOrderByCreatedAtDesc(userId: UUID, purpose: OtpPurpose): OtpChallenge?
    fun countByUserIdAndPurposeAndCreatedAtAfter(userId: UUID, purpose: OtpPurpose, after: Instant): Long
}
