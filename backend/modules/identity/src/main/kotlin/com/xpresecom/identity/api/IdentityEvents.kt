package com.xpresecom.identity.api

/** Public contract of the identity module: other modules may depend on this package only. */
object IdentityEvents {
    const val TOPIC = "identity.user"
    const val USER_REGISTERED = "UserRegistered"
}
