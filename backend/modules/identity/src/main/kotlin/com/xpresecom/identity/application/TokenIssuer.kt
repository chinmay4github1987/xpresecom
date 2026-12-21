package com.xpresecom.identity.application

import com.xpresecom.identity.domain.User
import org.springframework.beans.factory.annotation.Value
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm
import org.springframework.security.oauth2.jwt.JwsHeader
import org.springframework.security.oauth2.jwt.JwtClaimsSet
import org.springframework.security.oauth2.jwt.JwtEncoder
import org.springframework.security.oauth2.jwt.JwtEncoderParameters
import org.springframework.stereotype.Component
import java.security.MessageDigest
import java.security.SecureRandom
import java.time.Clock
import java.time.Duration
import java.util.Base64
import java.util.HexFormat

data class IssuedAccessToken(val value: String, val expiresIn: Long)

@Component
class TokenIssuer(
    private val encoder: JwtEncoder,
    private val clock: Clock,
    @Value("\${xpresecom.security.issuer}") private val issuer: String,
    @Value("\${xpresecom.security.access-token-ttl:PT15M}") private val accessTtl: Duration,
) {
    private val random = SecureRandom()

    fun accessToken(user: User): IssuedAccessToken {
        val now = clock.instant()
        val claims = JwtClaimsSet.builder()
            .issuer(issuer)
            .subject(user.id.toString())
            .issuedAt(now)
            .expiresAt(now.plus(accessTtl))
            .claim("roles", user.roles.map { it.name }.sorted())
            .build()
        val header = JwsHeader.with(SignatureAlgorithm.RS256).build()
        val jwt = encoder.encode(JwtEncoderParameters.from(header, claims))
        return IssuedAccessToken(jwt.tokenValue, accessTtl.seconds)
    }

    /** 256 bits of randomness, URL-safe. Returned to the client once; only the hash is stored. */
    fun newRefreshTokenValue(): String {
        val bytes = ByteArray(32).also(random::nextBytes)
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
    }

    companion object {
        fun hash(token: String): String =
            HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.toByteArray(Charsets.UTF_8)))
    }
}
