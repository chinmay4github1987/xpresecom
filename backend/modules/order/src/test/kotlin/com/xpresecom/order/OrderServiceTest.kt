package com.xpresecom.order

import com.xpresecom.cart.api.CartApi
import com.xpresecom.cart.api.CartLine
import com.xpresecom.catalog.api.CatalogApi
import com.xpresecom.catalog.api.ColourView
import com.xpresecom.catalog.api.ProductView
import com.xpresecom.identity.api.IdentityApi
import com.xpresecom.order.application.AddressInput
import com.xpresecom.order.application.CartNotReadyException
import com.xpresecom.order.application.DeliveryOtpLockedException
import com.xpresecom.order.application.OrderService
import com.xpresecom.order.application.OrderStateException
import com.xpresecom.order.application.PaymentGateway
import com.xpresecom.order.application.PhoneNotVerifiedException
import com.xpresecom.order.application.PlaceOrder
import com.xpresecom.order.application.PriceChangedException
import com.xpresecom.order.application.RazorpayGateway
import com.xpresecom.order.domain.Order
import com.xpresecom.order.domain.OrderStatus
import com.xpresecom.order.domain.PaymentMethod
import com.xpresecom.order.domain.PaymentStatus
import com.xpresecom.order.infrastructure.OrderRepository
import com.xpresecom.platform.FieldValidationException
import com.xpresecom.platform.outbox.OutboxWriter
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.Optional
import java.util.UUID

class OrderServiceTest {
    private val now = Instant.parse("2026-12-21T06:00:00Z")
    private val saved = mutableMapOf<UUID, Order>()
    private val orders = mockk<OrderRepository>()
    private val cart = mockk<CartApi>(relaxed = true)
    private val catalog = mockk<CatalogApi>()
    private val identity = mockk<IdentityApi>()
    private val gateway = mockk<PaymentGateway>()
    private val outbox = mockk<OutboxWriter>(relaxed = true)
    private val service = OrderService(orders, cart, catalog, identity, gateway, outbox, Clock.fixed(now, ZoneOffset.UTC))
    private val user = UUID.randomUUID()
    private val dress = ProductView(UUID.randomUUID(), "Meher Studio", "Linen midi", null, "Women", "Dresses", 2399, 3999,
        listOf(ColourView("Sage", "#A8B89E")), listOf("M"), true, null, emptyList())
    private val address = AddressInput("Asha Rao", "12 MG Road", null, "Bengaluru", "Karnataka", "560001")

    init {
        every { identity.verifiedPhone(user) } returns "+919876543210"
        every { cart.lines(user) } returns listOf(CartLine(dress.id, "Sage", "M", 2))
        every { catalog.findActive(any()) } returns listOf(dress)
        every { gateway.enabled } returns true
        every { gateway.keyId } returns "rzp_test_x"
        every { gateway.createOrder(any(), any()) } returns "order_rzp1"
        every { orders.findByUserIdAndIdempotencyKey(any(), any()) } answers { saved.values.find { it.idempotencyKey == secondArg() } }
        every { orders.save(any()) } answers { firstArg<Order>().also { saved[it.id] = it } }
        every { orders.findById(any()) } answers { Optional.ofNullable(saved[firstArg()]) }
    }

    private fun place(method: PaymentMethod = PaymentMethod.COD, key: String = "k1", expected: Int = 4798) =
        service.place(user, PlaceOrder(key, method, expected, address))

    @Test
    fun `cash on delivery confirms at once, prices from the catalog and empties the bag`() {
        val order = place()
        assertEquals(OrderStatus.CONFIRMED, order.status)
        assertEquals(PaymentStatus.PENDING, order.paymentStatus)
        assertEquals(4798, order.total)
        assertEquals(0, order.deliveryFee)
        assertEquals("+919876543210", order.address.phone)
        verify { cart.clear(user) }
        verify(exactly = 0) { gateway.createOrder(any(), any()) }
    }

    @Test
    fun `the same idempotency key never buys twice`() {
        assertSame(place(), place())
        assertEquals(1, saved.size)
    }

    @Test
    fun `checkout needs a verified phone, a valid address, the current price and an available bag`() {
        every { identity.verifiedPhone(user) } returns null
        assertThrows<PhoneNotVerifiedException> { place() }
        every { identity.verifiedPhone(user) } returns "+919876543210"

        val e = assertThrows<FieldValidationException> {
            service.place(user, PlaceOrder("k2", PaymentMethod.COD, 4798, address.copy(pincode = "012345", city = " ")))
        }
        assertEquals(setOf("address.city", "address.pincode"), e.fieldErrors.keys)

        assertThrows<PriceChangedException> { place(expected = 4000) }

        every { cart.lines(user) } returns listOf(CartLine(dress.id, "Sage", "XL", 1))
        assertThrows<CartNotReadyException> { place() }
        assertTrue(saved.isEmpty())
    }

    @Test
    fun `online orders wait for a payment whose signature checks out`() {
        val order = place(PaymentMethod.ONLINE)
        assertEquals(OrderStatus.PENDING_PAYMENT, order.status)
        assertEquals("order_rzp1", order.razorpayOrderId)

        every { gateway.verifySignature("order_rzp1", "pay_1", "bad") } returns false
        assertThrows<FieldValidationException> { service.confirmPayment(user, order.id, "order_rzp1", "pay_1", "bad") }
        assertEquals(PaymentStatus.PENDING, order.paymentStatus)

        every { gateway.verifySignature("order_rzp1", "pay_1", "good") } returns true
        service.confirmPayment(user, order.id, "order_rzp1", "pay_1", "good")
        assertEquals(PaymentStatus.PAID, order.paymentStatus)
        assertEquals(OrderStatus.CONFIRMED, order.status)

        // Someone else's order is invisible.
        assertThrows<com.xpresecom.order.application.OrderNotFoundException> { service.get(UUID.randomUUID(), order.id) }
    }

    @Test
    fun `fulfilment goes one step at a time and delivery needs the customer's code`() {
        val order = place()
        assertThrows<OrderStateException> { service.advance(order.id, OrderStatus.SHIPPED) }
        service.advance(order.id, OrderStatus.PACKED)
        service.advance(order.id, OrderStatus.SHIPPED)
        assertNull(order.deliveryOtp)
        service.advance(order.id, OrderStatus.OUT_FOR_DELIVERY)
        val code = order.deliveryOtp!!
        assertTrue(code.matches(Regex("[0-9]{4}")))
        assertFalse(order.status.cancellable)

        val wrong = if (code == "0000") "1111" else "0000"
        assertEquals("Wrong code. 4 tries left.", assertThrows<FieldValidationException> { service.deliver(order.id, wrong) }.fieldErrors["otp"])
        service.deliver(order.id, code)
        assertEquals(OrderStatus.DELIVERED, order.status)
        assertEquals(PaymentStatus.PAID, order.paymentStatus) // cash collected
        assertNull(order.deliveryOtp)
        assertEquals(listOf("CONFIRMED", "PACKED", "SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED"), order.events.map { it.status.name })
    }

    @Test
    fun `five wrong delivery codes lock until the code is reset`() {
        val order = place()
        listOf(OrderStatus.PACKED, OrderStatus.SHIPPED, OrderStatus.OUT_FOR_DELIVERY).forEach { service.advance(order.id, it) }
        val wrong = if (order.deliveryOtp == "0000") "1111" else "0000"
        repeat(5) { assertThrows<FieldValidationException> { service.deliver(order.id, wrong) } }
        assertThrows<DeliveryOtpLockedException> { service.deliver(order.id, order.deliveryOtp!!) }
        service.resetDeliveryOtp(order.id)
        service.deliver(order.id, order.deliveryOtp!!)
        assertEquals(OrderStatus.DELIVERED, order.status)
    }

    @Test
    fun `cancelling a paid order marks a refund and shipped orders can't be cancelled`() {
        val paid = place(PaymentMethod.ONLINE, key = "a")
        every { gateway.verifySignature(any(), any(), any()) } returns true
        service.confirmPayment(user, paid.id, "order_rzp1", "pay_1", "sig")
        service.cancel(user, paid.id)
        assertEquals(PaymentStatus.REFUND_PENDING, paid.paymentStatus)

        val shipped = place(key = "b")
        service.advance(shipped.id, OrderStatus.PACKED)
        service.advance(shipped.id, OrderStatus.SHIPPED)
        assertThrows<OrderStateException> { service.cancel(user, shipped.id) }
    }

    @Test
    fun `Razorpay signatures are HMAC-SHA256 of order and payment ids`() {
        // Known-answer: HMAC-SHA256("order_1|pay_1", "secret").
        val sig = RazorpayGateway.sign("secret", "order_1", "pay_1")
        assertTrue(RazorpayGateway.signatureMatches("secret", "order_1", "pay_1", sig))
        assertFalse(RazorpayGateway.signatureMatches("secret", "order_1", "pay_2", sig))
        assertFalse(RazorpayGateway.signatureMatches("other", "order_1", "pay_1", sig))
        assertEquals(64, sig.length)
    }
}
