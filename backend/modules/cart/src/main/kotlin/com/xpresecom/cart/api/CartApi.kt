package com.xpresecom.cart.api

import java.util.UUID

/** What checkout may do with a customer's bag. */
interface CartApi {
    fun lines(userId: UUID): List<CartLine>

    fun clear(userId: UUID)
}

data class CartLine(val productId: UUID, val colour: String, val size: String, val quantity: Int)

/** Delivery charge rule, shared by the bag (estimate) and checkout (authoritative). Amounts in whole rupees. */
object DeliveryPricing {
    const val FREE_DELIVERY_FROM = 999
    const val DELIVERY_FEE = 79

    fun fee(subtotal: Int): Int = if (subtotal == 0 || subtotal >= FREE_DELIVERY_FROM) 0 else DELIVERY_FEE
}
