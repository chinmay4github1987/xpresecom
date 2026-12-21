package com.xpresecom.customer.api

import java.util.UUID

/** Public contract of the customer module. */
interface CustomerApi {
    /** The city the customer saved on their profile, if any. */
    fun city(userId: UUID): String?
}
