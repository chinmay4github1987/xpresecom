package com.xpresecom.order.application

import com.xpresecom.cart.api.CartApi
import com.xpresecom.cart.api.DeliveryPricing
import com.xpresecom.catalog.api.CatalogApi
import com.xpresecom.identity.api.IdentityApi
import com.xpresecom.order.api.OrderApi
import com.xpresecom.order.api.OrderEvents
import com.xpresecom.order.domain.Address
import com.xpresecom.order.domain.Order
import com.xpresecom.order.domain.OrderItem
import com.xpresecom.order.domain.OrderStatus
import com.xpresecom.order.domain.PaymentMethod
import com.xpresecom.order.domain.PaymentStatus
import com.xpresecom.order.infrastructure.OrderRepository
import com.xpresecom.platform.DomainException
import com.xpresecom.platform.FieldValidationException
import com.xpresecom.platform.Ids
import com.xpresecom.platform.outbox.OutboxWriter
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.security.MessageDigest
import java.security.SecureRandom
import java.time.Clock
import java.util.UUID

class OrderNotFoundException : DomainException(HttpStatus.NOT_FOUND, "Not found", "Order not found.")
class PhoneNotVerifiedException : DomainException(
    HttpStatus.CONFLICT, "Phone not verified", "Verify your mobile number before placing an order.", type = "urn:xpresecom:phone-not-verified",
)
class EmptyCartException : DomainException(HttpStatus.CONFLICT, "Bag is empty", "Your bag is empty.")
class CartNotReadyException : DomainException(
    HttpStatus.CONFLICT, "Bag needs attention", "Some items in your bag are no longer available. Review your bag.", type = "urn:xpresecom:cart-not-ready",
)
class PriceChangedException(total: Int) : DomainException(
    HttpStatus.CONFLICT, "Prices changed", "Prices in your bag changed. The new total is ₹$total; review and place the order again.",
    type = "urn:xpresecom:price-changed",
)
class OrderStateException(detail: String) : DomainException(HttpStatus.CONFLICT, "Can't do that now", detail)
class DeliveryOtpLockedException : DomainException(
    HttpStatus.TOO_MANY_REQUESTS, "Too many wrong codes", "Too many wrong delivery codes. Reset the code and ask the customer for the new one.",
)

data class AddressInput(
    val fullName: String, val line1: String, val line2: String?, val city: String, val state: String, val pincode: String,
)

data class PlaceOrder(val idempotencyKey: String, val paymentMethod: PaymentMethod, val expectedTotal: Int, val address: AddressInput)

@Service
class OrderService(
    private val orders: OrderRepository,
    private val cart: CartApi,
    private val catalog: CatalogApi,
    private val identity: IdentityApi,
    private val gateway: PaymentGateway,
    private val outbox: OutboxWriter,
    private val clock: Clock,
) : OrderApi {

    @Transactional(readOnly = true)
    override fun deliveredSize(userId: UUID, productId: UUID): String? =
        orders.findByUserIdAndStatusOrderByPlacedAtDesc(userId, OrderStatus.DELIVERED)
            .firstNotNullOfOrNull { o -> o.items.firstOrNull { it.productId == productId }?.size }

    private val random = SecureRandom()

    /**
     * Turns the bag into an order, priced from the live catalog (never from the client). The same
     * idempotency key returns the same order, so a double submit can't buy twice.
     */
    @Transactional
    fun place(userId: UUID, cmd: PlaceOrder): Order {
        orders.findByUserIdAndIdempotencyKey(userId, cmd.idempotencyKey)?.let { return it }

        val phone = identity.verifiedPhone(userId) ?: throw PhoneNotVerifiedException()
        val address = validate(cmd.address, phone)
        if (cmd.paymentMethod == PaymentMethod.ONLINE && !gateway.enabled) {
            throw FieldValidationException(mapOf("paymentMethod" to "Online payment isn't set up yet. Choose cash on delivery."))
        }

        val lines = cart.lines(userId).ifEmpty { throw EmptyCartException() }
        val products = catalog.findActive(lines.map { it.productId }.distinct()).associateBy { it.id }
        val items = lines.map { line ->
            val p = products[line.productId]
            if (p == null || line.size !in p.sizes || p.colours.none { it.name == line.colour }) throw CartNotReadyException()
            OrderItem(p.id, p.brand, p.name, line.colour, line.size, line.quantity, p.price, p.mrp, p.images.firstOrNull()?.url)
        }
        val subtotal = items.sumOf { it.unitPrice * it.quantity }
        val fee = DeliveryPricing.fee(subtotal)
        val total = subtotal + fee
        if (total != cmd.expectedTotal) throw PriceChangedException(total)

        val now = clock.instant()
        val number = "XE" + String.format("%010d", random.nextLong(10_000_000_000L))
        val online = cmd.paymentMethod == PaymentMethod.ONLINE
        val order = Order(
            id = Ids.uuidV7(clock), number = number, userId = userId, idempotencyKey = cmd.idempotencyKey,
            status = if (online) OrderStatus.PENDING_PAYMENT else OrderStatus.CONFIRMED,
            paymentMethod = cmd.paymentMethod, paymentStatus = PaymentStatus.PENDING,
            subtotal = subtotal, mrpTotal = items.sumOf { it.mrp * it.quantity }, deliveryFee = fee, total = total,
            address = address, items = items.toMutableList(), placedAt = now, updatedAt = now,
        )
        order.events.add(com.xpresecom.order.domain.OrderEvent(order.status,
            if (online) "Order placed. Waiting for payment." else "Order placed. Pay ₹$total in cash on delivery.", now))
        // Gateway order first: if it fails, nothing is saved and the bag is untouched.
        if (online) order.razorpayOrderId = gateway.createOrder(number, total)

        orders.save(order)
        cart.clear(userId)
        outbox.append(OrderEvents.TOPIC, OrderEvents.PLACED, order.id.toString(), mapOf(
            "orderId" to order.id.toString(), "userId" to userId.toString(), "total" to total,
            "paymentMethod" to order.paymentMethod.name, "items" to items.size,
        ))
        return order
    }

    /** Called with what Razorpay's checkout returned; trusted only after the signature checks out. */
    @Transactional
    fun confirmPayment(userId: UUID, orderId: UUID, gatewayOrderId: String, paymentId: String, signature: String): Order {
        val order = own(userId, orderId)
        if (order.paymentStatus == PaymentStatus.PAID && order.razorpayPaymentId == paymentId) return order
        if (order.status != OrderStatus.PENDING_PAYMENT) throw OrderStateException("This order isn't waiting for payment.")
        if (gatewayOrderId != order.razorpayOrderId || !gateway.verifySignature(gatewayOrderId, paymentId, signature)) {
            throw FieldValidationException(mapOf("payment" to "We couldn't verify this payment. If money was taken, it will be refunded automatically."))
        }
        val now = clock.instant()
        order.paymentStatus = PaymentStatus.PAID
        order.razorpayPaymentId = paymentId
        order.moveTo(OrderStatus.CONFIRMED, "Payment of ₹${order.total} received.", now)
        outbox.append(OrderEvents.TOPIC, OrderEvents.PAID, order.id.toString(), mapOf("orderId" to order.id.toString(), "paymentId" to paymentId))
        return order
    }

    @Transactional
    fun cancel(userId: UUID, orderId: UUID): Order {
        val order = own(userId, orderId)
        if (order.status == OrderStatus.CANCELLED) return order
        if (!order.status.cancellable) throw OrderStateException("This order has shipped and can no longer be cancelled.")
        val refund = order.paymentStatus == PaymentStatus.PAID
        order.paymentStatus = if (refund) PaymentStatus.REFUND_PENDING else PaymentStatus.VOID
        order.moveTo(OrderStatus.CANCELLED, if (refund) "Cancelled. ₹${order.total} will be refunded." else "Cancelled.", clock.instant())
        order.deliveryOtp = null
        outbox.append(OrderEvents.TOPIC, OrderEvents.CANCELLED, order.id.toString(), mapOf("orderId" to order.id.toString(), "refund" to refund))
        return order
    }

    @Transactional(readOnly = true)
    fun mine(userId: UUID): List<Order> = orders.findByUserIdOrderByPlacedAtDesc(userId)

    @Transactional(readOnly = true)
    fun get(userId: UUID, orderId: UUID): Order = own(userId, orderId)

    // --- Operations (ADMIN) -------------------------------------------------------------------

    @Transactional(readOnly = true)
    fun openOrders(): List<Order> =
        orders.findByStatusInOrderByPlacedAtAsc(listOf(OrderStatus.CONFIRMED, OrderStatus.PACKED, OrderStatus.SHIPPED, OrderStatus.OUT_FOR_DELIVERY))

    /** Moves a confirmed order one step along fulfilment. Going out for delivery creates the handover code. */
    @Transactional
    fun advance(orderId: UUID, to: OrderStatus): Order {
        val order = orders.findById(orderId).orElseThrow { OrderNotFoundException() }
        if (order.status.nextFulfilmentStep() != to) {
            throw OrderStateException("An order that is ${label(order.status)} can't move to ${label(to)}.")
        }
        val note = when (to) {
            OrderStatus.PACKED -> "Packed and ready to ship."
            OrderStatus.SHIPPED -> "Shipped."
            OrderStatus.OUT_FOR_DELIVERY -> "Out for delivery. Share your delivery code with the delivery person."
            else -> null
        }
        if (to == OrderStatus.OUT_FOR_DELIVERY) newDeliveryOtp(order)
        order.moveTo(to, note, clock.instant())
        outbox.append(OrderEvents.TOPIC, OrderEvents.STATUS_CHANGED, order.id.toString(), mapOf("orderId" to order.id.toString(), "status" to to.name))
        return order
    }

    /** The delivery person enters the customer's code; only a match marks the order delivered. */
    @Transactional(noRollbackFor = [FieldValidationException::class, DeliveryOtpLockedException::class])
    fun deliver(orderId: UUID, otp: String): Order {
        val order = orders.findById(orderId).orElseThrow { OrderNotFoundException() }
        if (order.status != OrderStatus.OUT_FOR_DELIVERY) throw OrderStateException("Only orders out for delivery can be delivered.")
        if (order.deliveryOtpAttempts >= MAX_OTP_ATTEMPTS) throw DeliveryOtpLockedException()
        val expected = order.deliveryOtp ?: throw DeliveryOtpLockedException()
        if (!MessageDigest.isEqual(expected.toByteArray(), otp.trim().toByteArray())) {
            order.deliveryOtpAttempts++
            val left = MAX_OTP_ATTEMPTS - order.deliveryOtpAttempts
            throw FieldValidationException(mapOf("otp" to if (left > 0) "Wrong code. $left tries left." else "Wrong code. Reset the code to try again."))
        }
        val now = clock.instant()
        order.deliveryOtp = null
        val cod = order.paymentMethod == PaymentMethod.COD
        if (cod) order.paymentStatus = PaymentStatus.PAID
        order.moveTo(OrderStatus.DELIVERED, if (cod) "Delivered. ₹${order.total} collected in cash." else "Delivered.", now)
        outbox.append(OrderEvents.TOPIC, OrderEvents.DELIVERED, order.id.toString(), mapOf("orderId" to order.id.toString()))
        return order
    }

    /** After too many wrong tries: a fresh code appears on the customer's order page. */
    @Transactional
    fun resetDeliveryOtp(orderId: UUID): Order {
        val order = orders.findById(orderId).orElseThrow { OrderNotFoundException() }
        if (order.status != OrderStatus.OUT_FOR_DELIVERY) throw OrderStateException("Only orders out for delivery have a delivery code.")
        newDeliveryOtp(order)
        order.updatedAt = clock.instant()
        return order
    }

    private fun newDeliveryOtp(order: Order) {
        order.deliveryOtp = String.format("%04d", random.nextInt(10_000))
        order.deliveryOtpAttempts = 0
    }

    private fun own(userId: UUID, orderId: UUID): Order =
        orders.findById(orderId).filter { it.userId == userId }.orElseThrow { OrderNotFoundException() }

    private fun validate(a: AddressInput, phone: String): Address {
        val e = linkedMapOf<String, String>()
        fun check(field: String, value: String?, max: Int, label: String) {
            when {
                value.isNullOrBlank() -> e[field] = "Enter $label."
                value.trim().length > max -> e[field] = "Use up to $max characters."
            }
        }
        check("address.fullName", a.fullName, 120, "the recipient's name")
        check("address.line1", a.line1, 200, "the house and street")
        if ((a.line2?.trim()?.length ?: 0) > 200) e["address.line2"] = "Use up to 200 characters."
        check("address.city", a.city, 80, "the city")
        check("address.state", a.state, 60, "the state")
        if (!a.pincode.trim().matches(Regex("^[1-9][0-9]{5}$"))) e["address.pincode"] = "Enter a 6-digit PIN code."
        if (e.isNotEmpty()) throw FieldValidationException(e)
        return Address(a.fullName.trim(), phone, a.line1.trim(), a.line2?.trim()?.ifEmpty { null }, a.city.trim(), a.state.trim(), a.pincode.trim())
    }

    companion object {
        const val MAX_OTP_ATTEMPTS = 5
        fun label(s: OrderStatus) = s.name.lowercase().replace('_', ' ')
    }
}
