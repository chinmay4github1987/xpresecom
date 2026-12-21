package com.xpresecom.order.api

import java.util.UUID

/** Public contract of the order module. */
interface OrderApi {
    /** The size of the customer's most recent delivered purchase of this product, or null if they have not received it. */
    fun deliveredSize(userId: UUID, productId: UUID): String?
}
