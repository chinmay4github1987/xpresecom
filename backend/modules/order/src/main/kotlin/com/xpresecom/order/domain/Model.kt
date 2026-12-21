package com.xpresecom.order.domain

import jakarta.persistence.CollectionTable
import jakarta.persistence.Column
import jakarta.persistence.ElementCollection
import jakarta.persistence.Embeddable
import jakarta.persistence.Embedded
import jakarta.persistence.Entity
import jakarta.persistence.EnumType
import jakarta.persistence.Enumerated
import jakarta.persistence.FetchType
import jakarta.persistence.Id
import jakarta.persistence.JoinColumn
import jakarta.persistence.OrderColumn
import jakarta.persistence.Table
import jakarta.persistence.Version
import java.time.Instant
import java.util.UUID

/**
 * PENDING_PAYMENT -> CONFIRMED -> PACKED -> SHIPPED -> OUT_FOR_DELIVERY -> DELIVERED (needs the customer's OTP).
 * COD orders start at CONFIRMED. A customer may cancel until the order ships.
 */
enum class OrderStatus {
    PENDING_PAYMENT, CONFIRMED, PACKED, SHIPPED, OUT_FOR_DELIVERY, DELIVERED, CANCELLED;

    /** The next step operations staff may move an order to, if any (delivery itself needs the OTP). */
    fun nextFulfilmentStep(): OrderStatus? = when (this) {
        CONFIRMED -> PACKED
        PACKED -> SHIPPED
        SHIPPED -> OUT_FOR_DELIVERY
        else -> null
    }

    val cancellable get() = this == PENDING_PAYMENT || this == CONFIRMED || this == PACKED
}

enum class PaymentMethod { COD, ONLINE }

/** PENDING: not paid yet (COD is collected at delivery). REFUND_PENDING: paid online, then cancelled. VOID: cancelled before payment. */
enum class PaymentStatus { PENDING, PAID, REFUND_PENDING, VOID }

@Embeddable
class Address(
    @Column(name = "ship_name", nullable = false) val fullName: String,
    @Column(name = "ship_phone", nullable = false) val phone: String,
    @Column(name = "ship_line1", nullable = false) val line1: String,
    @Column(name = "ship_line2") val line2: String?,
    @Column(name = "ship_city", nullable = false) val city: String,
    @Column(name = "ship_state", nullable = false) val state: String,
    @Column(name = "ship_pincode", nullable = false) val pincode: String,
)

/** What was bought, frozen at the price paid. */
@Embeddable
class OrderItem(
    @Column(name = "product_id", nullable = false) val productId: UUID,
    @Column(nullable = false) val brand: String,
    @Column(nullable = false) val name: String,
    @Column(nullable = false) val colour: String,
    @Column(nullable = false) val size: String,
    @Column(nullable = false) val quantity: Int,
    @Column(name = "unit_price", nullable = false) val unitPrice: Int,
    @Column(nullable = false) val mrp: Int,
    @Column(name = "image_url") val imageUrl: String?,
)

@Embeddable
class OrderEvent(
    @Enumerated(EnumType.STRING) @Column(nullable = false) val status: OrderStatus,
    val note: String?,
    @Column(nullable = false) val at: Instant,
)

@Entity
@Table(name = "orders", schema = "orders")
class Order(
    @Id val id: UUID,
    @Column(nullable = false) val number: String,
    @Column(name = "user_id", nullable = false) val userId: UUID,
    @Column(name = "idempotency_key", nullable = false) val idempotencyKey: String,
    @Enumerated(EnumType.STRING) @Column(nullable = false) var status: OrderStatus,
    @Enumerated(EnumType.STRING) @Column(name = "payment_method", nullable = false) val paymentMethod: PaymentMethod,
    @Enumerated(EnumType.STRING) @Column(name = "payment_status", nullable = false) var paymentStatus: PaymentStatus,
    @Column(nullable = false) val subtotal: Int,
    @Column(name = "mrp_total", nullable = false) val mrpTotal: Int,
    @Column(name = "delivery_fee", nullable = false) val deliveryFee: Int,
    @Column(nullable = false) val total: Int,
    @Embedded val address: Address,
    // Eager: an order is always shown with its items and timeline, and views are built after the transaction.
    // Indexed lists (@OrderColumn), so fetching both eagerly is safe.
    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "order_items", schema = "orders", joinColumns = [JoinColumn(name = "order_id")])
    @OrderColumn(name = "position")
    val items: MutableList<OrderItem>,
    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "order_events", schema = "orders", joinColumns = [JoinColumn(name = "order_id")])
    @OrderColumn(name = "position")
    val events: MutableList<OrderEvent> = mutableListOf(),
    @Column(name = "razorpay_order_id") var razorpayOrderId: String? = null,
    @Column(name = "razorpay_payment_id") var razorpayPaymentId: String? = null,
    /** Shown to the customer while out for delivery; the delivery person must enter it. Cleared once delivered. */
    @Column(name = "delivery_otp") var deliveryOtp: String? = null,
    @Column(name = "delivery_otp_attempts", nullable = false) var deliveryOtpAttempts: Int = 0,
    @Column(name = "placed_at", nullable = false) val placedAt: Instant,
    @Column(name = "updated_at", nullable = false) var updatedAt: Instant,
    @Version var version: Long? = null,
) {
    fun moveTo(next: OrderStatus, note: String?, at: Instant) {
        status = next
        updatedAt = at
        events.add(OrderEvent(next, note, at))
    }
}
