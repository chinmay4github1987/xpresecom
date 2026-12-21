package com.xpresecom.order.web

import com.xpresecom.order.application.AddressInput
import com.xpresecom.order.application.OrderService
import com.xpresecom.order.application.PaymentGateway
import com.xpresecom.order.application.PlaceOrder
import com.xpresecom.order.domain.Order
import com.xpresecom.order.domain.OrderStatus
import com.xpresecom.order.domain.PaymentMethod
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.util.UUID

data class AddressRequest(
    val fullName: String = "", val line1: String = "", val line2: String? = null,
    val city: String = "", val state: String = "", val pincode: String = "",
)

data class PlaceOrderRequest(
    @field:NotBlank(message = "Missing idempotency key.") @field:Size(max = 64) val idempotencyKey: String?,
    @field:Pattern(regexp = "^(COD|ONLINE)$", message = "Choose cash on delivery or pay online.") val paymentMethod: String?,
    @field:NotNull(message = "Missing expected total.") val expectedTotal: Int?,
    @field:NotNull(message = "Enter a delivery address.") val address: AddressRequest?,
)

data class ConfirmPaymentRequest(
    @field:NotBlank val razorpayOrderId: String?,
    @field:NotBlank val razorpayPaymentId: String?,
    @field:NotBlank val razorpaySignature: String?,
)

data class StatusRequest(@field:NotNull(message = "Choose a status.") @field:Pattern(regexp = "^(PACKED|SHIPPED|OUT_FOR_DELIVERY)$", message = "Choose PACKED, SHIPPED or OUT_FOR_DELIVERY.") val status: String?)

data class DeliverRequest(@field:NotNull(message = "Enter the customer's 4-digit code.") @field:Pattern(regexp = "^\\s*[0-9]{4}\\s*$", message = "Enter the customer's 4-digit code.") val otp: String?)

data class PaymentOptions(val cod: Boolean, val online: Boolean, val razorpayKeyId: String?)

data class OrderItemView(
    val productId: UUID, val brand: String, val name: String, val colour: String, val size: String,
    val quantity: Int, val unitPrice: Int, val mrp: Int, val imageUrl: String?, val lineTotal: Int,
)

data class AddressView(val fullName: String, val phone: String, val line1: String, val line2: String?, val city: String, val state: String, val pincode: String)

data class TimelineEntry(val status: String, val note: String?, val at: Instant)

/** What the browser needs to open Razorpay checkout for an order awaiting payment. */
data class PaymentSession(val keyId: String, val razorpayOrderId: String, val amountPaise: Int, val currency: String = "INR")

data class OrderView(
    val id: UUID,
    val number: String,
    val status: String,
    val paymentMethod: String,
    val paymentStatus: String,
    val items: List<OrderItemView>,
    val subtotal: Int,
    val mrpTotal: Int,
    val deliveryFee: Int,
    val total: Int,
    val address: AddressView,
    val placedAt: Instant,
    val timeline: List<TimelineEntry>,
    val cancellable: Boolean,
    /** Only for the customer, only while out for delivery. */
    val deliveryOtp: String?,
    val payment: PaymentSession?,
)

data class OrderSummary(val id: UUID, val number: String, val status: String, val paymentStatus: String, val total: Int, val itemCount: Int, val imageUrl: String?, val placedAt: Instant)

private fun Order.toView(gateway: PaymentGateway, forCustomer: Boolean) = OrderView(
    id, number, status.name, paymentMethod.name, paymentStatus.name,
    items.map { OrderItemView(it.productId, it.brand, it.name, it.colour, it.size, it.quantity, it.unitPrice, it.mrp, it.imageUrl, it.unitPrice * it.quantity) },
    subtotal, mrpTotal, deliveryFee, total,
    with(address) { AddressView(fullName, phone, line1, line2, city, state, pincode) },
    placedAt, events.map { TimelineEntry(it.status.name, it.note, it.at) },
    cancellable = status.cancellable,
    deliveryOtp = if (forCustomer && status == OrderStatus.OUT_FOR_DELIVERY) deliveryOtp else null,
    payment = razorpayOrderId?.takeIf { forCustomer && status == OrderStatus.PENDING_PAYMENT }?.let { PaymentSession(gateway.keyId, it, total * 100) },
)

/** The signed-in customer's orders. */
@RestController
@RequestMapping("/api/v1/orders")
class OrderController(private val orders: OrderService, private val gateway: PaymentGateway) {

    @GetMapping("/payment-options")
    fun paymentOptions() = PaymentOptions(cod = true, online = gateway.enabled, razorpayKeyId = gateway.keyId.takeIf { gateway.enabled })

    @PostMapping
    fun place(@AuthenticationPrincipal jwt: Jwt, @Valid @RequestBody req: PlaceOrderRequest): ResponseEntity<OrderView> {
        val a = req.address!!
        val order = orders.place(user(jwt), PlaceOrder(req.idempotencyKey!!, PaymentMethod.valueOf(req.paymentMethod ?: "COD"), req.expectedTotal!!,
            AddressInput(a.fullName, a.line1, a.line2, a.city, a.state, a.pincode)))
        return ResponseEntity.status(HttpStatus.CREATED).body(order.toView(gateway, forCustomer = true))
    }

    @GetMapping
    fun mine(@AuthenticationPrincipal jwt: Jwt): List<OrderSummary> = orders.mine(user(jwt)).map {
        OrderSummary(it.id, it.number, it.status.name, it.paymentStatus.name, it.total, it.items.sumOf { i -> i.quantity }, it.items.firstOrNull()?.imageUrl, it.placedAt)
    }

    @GetMapping("/{id}")
    fun get(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID): OrderView = orders.get(user(jwt), id).toView(gateway, forCustomer = true)

    @PostMapping("/{id}/payment")
    fun confirmPayment(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @Valid @RequestBody req: ConfirmPaymentRequest): OrderView =
        orders.confirmPayment(user(jwt), id, req.razorpayOrderId!!, req.razorpayPaymentId!!, req.razorpaySignature!!).toView(gateway, forCustomer = true)

    @PostMapping("/{id}/cancel")
    fun cancel(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID): OrderView = orders.cancel(user(jwt), id).toView(gateway, forCustomer = true)

    private fun user(jwt: Jwt) = UUID.fromString(jwt.subject)
}

/** Operations console: fulfilment and delivery. Path is ADMIN-only in SecurityConfig. */
@RestController
@RequestMapping("/api/v1/admin/orders")
class AdminOrderController(private val orders: OrderService, private val gateway: PaymentGateway) {

    @GetMapping
    fun open(): List<OrderView> = orders.openOrders().map { it.toView(gateway, forCustomer = false) }

    @PostMapping("/{id}/status")
    fun advance(@PathVariable id: UUID, @Valid @RequestBody req: StatusRequest): OrderView =
        orders.advance(id, OrderStatus.valueOf(req.status!!)).toView(gateway, forCustomer = false)

    @PostMapping("/{id}/deliver")
    fun deliver(@PathVariable id: UUID, @Valid @RequestBody req: DeliverRequest): OrderView =
        orders.deliver(id, req.otp!!).toView(gateway, forCustomer = false)

    @PostMapping("/{id}/delivery-otp")
    fun resetOtp(@PathVariable id: UUID): OrderView = orders.resetDeliveryOtp(id).toView(gateway, forCustomer = false)
}
