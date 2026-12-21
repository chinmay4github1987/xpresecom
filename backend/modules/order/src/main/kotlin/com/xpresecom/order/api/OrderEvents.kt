package com.xpresecom.order.api

/** Events the order module publishes through the outbox. */
object OrderEvents {
    const val TOPIC = "orders.order"
    const val PLACED = "OrderPlaced"
    const val PAID = "OrderPaid"
    const val STATUS_CHANGED = "OrderStatusChanged"
    const val DELIVERED = "OrderDelivered"
    const val CANCELLED = "OrderCancelled"
}
