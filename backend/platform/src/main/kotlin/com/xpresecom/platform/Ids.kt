package com.xpresecom.platform

import java.security.SecureRandom
import java.time.Clock
import java.util.UUID

/** Time-ordered UUIDv7 (RFC 9562) so primary-key indexes stay append-friendly. */
object Ids {
    private val random = SecureRandom()

    fun uuidV7(clock: Clock = Clock.systemUTC()): UUID {
        val millis = clock.millis()
        val randA = random.nextInt(1 shl 12).toLong()
        val msb = (millis shl 16) or (0x7L shl 12) or randA
        val randB = random.nextLong() and 0x3FFF_FFFF_FFFF_FFFFL
        val lsb = randB or Long.MIN_VALUE // variant 0b10
        return UUID(msb, lsb)
    }
}
