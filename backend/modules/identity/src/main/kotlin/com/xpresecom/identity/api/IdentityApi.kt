package com.xpresecom.identity.api

import java.util.UUID

/** What other modules may ask identity about a user. */
interface IdentityApi {
    /** The user's phone if it has been verified with a one-time code, else null. */
    fun verifiedPhone(userId: UUID): String?

    fun contact(userId: UUID): UserContact?
}

data class UserContact(val fullName: String, val email: String, val phone: String?, val phoneVerified: Boolean)
