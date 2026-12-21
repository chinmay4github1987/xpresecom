package com.xpresecom.identity.application

import com.xpresecom.identity.api.IdentityApi
import com.xpresecom.identity.api.UserContact
import com.xpresecom.identity.domain.OtpChallenge
import com.xpresecom.identity.domain.OtpPurpose
import com.xpresecom.identity.infrastructure.OtpChallengeRepository
import com.xpresecom.identity.infrastructure.UserRepository
import com.xpresecom.platform.DomainException
import com.xpresecom.platform.FieldValidationException
import com.xpresecom.platform.Ids
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.security.MessageDigest
import java.security.SecureRandom
import java.time.Clock
import java.time.Duration
import java.util.HexFormat
import java.util.UUID

/** Delivers a one-time code. Swap the bean for an SMS provider (MSG91, Twilio...) in production. */
fun interface OtpSender {
    fun send(phone: String, code: String)
}

/** Dev mode: "sends" codes by writing them to the server log. Never use where real customers sign in. */
@Component
class LoggingOtpSender : OtpSender {
    private val log = LoggerFactory.getLogger(javaClass)

    init {
        log.warn("OTP codes are written to this log (dev mode). Replace LoggingOtpSender with an SMS sender before going live.")
    }

    override fun send(phone: String, code: String) = log.info("OTP for {}: {} (dev mode, not sent by SMS)", phone, code)
}

data class OtpSent(val phone: String, val expiresInSeconds: Long, val resendInSeconds: Long)

class OtpRateLimitedException(detail: String) : DomainException(HttpStatus.TOO_MANY_REQUESTS, "Too many codes", detail)

@Service
class PhoneVerificationService(
    private val users: UserRepository,
    private val challenges: OtpChallengeRepository,
    private val sender: OtpSender,
    private val clock: Clock,
) : IdentityApi {
    private val random = SecureRandom()

    /** Sends a 6-digit code to [rawPhone]. One code per 30 seconds and five per hour for each user. */
    @Transactional
    fun requestCode(userId: UUID, rawPhone: String): OtpSent {
        val phone = normalisePhone(rawPhone) ?: throw FieldValidationException(mapOf("phone" to "Enter a 10-digit Indian mobile number, or a number starting with +."))
        val now = clock.instant()
        challenges.findFirstByUserIdAndPurposeOrderByCreatedAtDesc(userId, OtpPurpose.PHONE_VERIFY)?.let {
            val wait = Duration.between(now, it.createdAt.plus(RESEND_AFTER)).seconds
            if (wait > 0) throw OtpRateLimitedException("Wait $wait seconds before asking for another code.")
        }
        if (challenges.countByUserIdAndPurposeAndCreatedAtAfter(userId, OtpPurpose.PHONE_VERIFY, now.minus(Duration.ofHours(1))) >= MAX_PER_HOUR) {
            throw OtpRateLimitedException("Too many codes requested. Try again in an hour.")
        }
        val id = Ids.uuidV7(clock)
        val code = String.format("%06d", random.nextInt(1_000_000))
        challenges.save(OtpChallenge(id, userId, OtpPurpose.PHONE_VERIFY, phone, hash(id, code), now.plus(TTL), createdAt = now))
        sender.send(phone, code)
        return OtpSent(phone, TTL.seconds, RESEND_AFTER.seconds)
    }

    /** Checks the latest code for this phone; a correct one marks the phone verified on the user. */
    @Transactional(noRollbackFor = [FieldValidationException::class, OtpRateLimitedException::class])
    fun verify(userId: UUID, rawPhone: String, code: String): UserContact {
        val phone = normalisePhone(rawPhone) ?: throw FieldValidationException(mapOf("phone" to "Enter a valid mobile number."))
        val now = clock.instant()
        val challenge = challenges.findFirstByUserIdAndPurposeOrderByCreatedAtDesc(userId, OtpPurpose.PHONE_VERIFY)
            ?.takeIf { it.target == phone && it.consumedAt == null }
            ?: throw FieldValidationException(mapOf("code" to "Ask for a code for this number first."))
        if (!now.isBefore(challenge.expiresAt)) throw FieldValidationException(mapOf("code" to "This code has expired. Ask for a new one."))
        if (challenge.attempts >= MAX_ATTEMPTS) throw OtpRateLimitedException("Too many wrong codes. Ask for a new one.")

        val ok = MessageDigest.isEqual(challenge.codeHash.toByteArray(), hash(challenge.id, code.trim()).toByteArray())
        if (!ok) {
            challenge.attempts++
            val left = MAX_ATTEMPTS - challenge.attempts
            throw FieldValidationException(mapOf("code" to if (left > 0) "That code is incorrect. $left tries left." else "That code is incorrect. Ask for a new one."))
        }
        challenge.consumedAt = now
        val user = users.findById(userId).orElseThrow { InvalidAccessTokenException() }
        user.phone = phone
        user.phoneVerifiedAt = now
        user.updatedAt = now
        return UserContact(user.fullName, user.email, user.phone, true)
    }

    @Transactional(readOnly = true)
    override fun verifiedPhone(userId: UUID): String? =
        users.findById(userId).orElse(null)?.takeIf { it.phoneVerifiedAt != null }?.phone

    @Transactional(readOnly = true)
    override fun contact(userId: UUID): UserContact? =
        users.findById(userId).orElse(null)?.let { UserContact(it.fullName, it.email, it.phone, it.phoneVerifiedAt != null) }

    companion object {
        val TTL: Duration = Duration.ofMinutes(10)
        val RESEND_AFTER: Duration = Duration.ofSeconds(30)
        const val MAX_PER_HOUR = 5
        const val MAX_ATTEMPTS = 5

        /** 10 digits (optionally with a leading 0 or 91) become +91XXXXXXXXXX; "+" numbers keep their country code. */
        fun normalisePhone(raw: String): String? {
            val compact = raw.replace(Regex("[\\s()-]"), "")
            val digits = compact.removePrefix("+")
            if (!digits.all(Char::isDigit)) return null
            return when {
                compact.startsWith("+") && digits.length in 10..15 -> "+$digits"
                digits.length == 10 && digits[0] in '6'..'9' -> "+91$digits"
                digits.length == 11 && digits[0] == '0' && digits[1] in '6'..'9' -> "+91${digits.substring(1)}"
                digits.length == 12 && digits.startsWith("91") && digits[2] in '6'..'9' -> "+$digits"
                else -> null
            }
        }

        // The challenge id salts the hash, so equal codes on different challenges hash differently.
        fun hash(challengeId: UUID, code: String): String =
            HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest("$challengeId:$code".toByteArray()))
    }
}
