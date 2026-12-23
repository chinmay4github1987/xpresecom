package com.xpresecom.cart

import com.xpresecom.cart.application.CartService
import com.xpresecom.cart.domain.CartItem
import com.xpresecom.cart.infrastructure.CartItemRepository
import com.xpresecom.catalog.api.CatalogApi
import com.xpresecom.catalog.api.ColourView
import com.xpresecom.catalog.api.ProductView
import com.xpresecom.platform.FieldValidationException
import io.mockk.every
import io.mockk.mockk
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

class CartServiceTest {
    private val now = Instant.parse("2026-12-21T06:00:00Z")
    private val stored = mutableListOf<CartItem>()
    private val items = mockk<CartItemRepository>(relaxed = true)
    private val catalog = mockk<CatalogApi>()
    private val service = CartService(items, catalog, Clock.fixed(now, ZoneOffset.UTC))
    private val user = UUID.randomUUID()
    private val kurta = ProductView(UUID.randomUUID(), "Chhaap", "Kurta", null, "Women", "Ethnic wear", 600, 900,
        listOf(ColourView("Indigo", "#293359")), listOf("S", "M"), false, null, emptyList())

    init {
        every { catalog.findActive(any()) } answers { firstArg<Collection<UUID>>().mapNotNull { if (it == kurta.id) kurta else null } }
        every { items.save(any()) } answers { firstArg<CartItem>().also { stored += it } }
        every { items.findByUserIdOrderByCreatedAt(user) } answers { stored.toList() }
        every { items.findByUserIdAndProductIdAndColourAndSize(user, any(), any(), any()) } answers {
            stored.find { it.productId == secondArg() && it.colour == thirdArg() && it.size == arg(3) }
        }
        every { items.countByUserId(user) } answers { stored.size.toLong() }
    }

    @Test
    fun `adding the same line twice raises its quantity, capped at 10, and prices it live`() {
        service.add(user, kurta.id, "Indigo", "M", 1)
        val bag = service.add(user, kurta.id, "Indigo", "M", 1)
        assertEquals(1, bag.lines.size)
        assertEquals(2, bag.lines.single().quantity)
        assertEquals(1200, bag.subtotal)
        assertEquals(0, bag.deliveryFee) // free from ₹999
        assertEquals(1200, bag.total)
        assertEquals(10, service.add(user, kurta.id, "Indigo", "M", 9).lines.single().quantity)
    }

    @Test
    fun `small bags pay delivery`() {
        val bag = service.add(user, kurta.id, "Indigo", "S", 1)
        assertEquals(79, bag.deliveryFee)
        assertEquals(679, bag.total)
    }

    @Test
    fun `sizes and colours must be ones the product offers`() {
        val e = assertThrows<FieldValidationException> { service.add(user, kurta.id, "Red", "XL", 1) }
        assertEquals(setOf("size", "colour"), e.fieldErrors.keys)
        assertThrows<FieldValidationException> { service.add(user, UUID.randomUUID(), "Indigo", "M", 1) }
    }

    @Test
    fun `a line whose product was withdrawn is flagged and blocks checkout`() {
        stored += CartItem(UUID.randomUUID(), user, UUID.randomUUID(), "Red", "M", 1, now, now)
        service.add(user, kurta.id, "Indigo", "M", 1)
        val bag = service.view(user)
        assertEquals("No longer available. Remove it to continue.", bag.lines.first().problem)
        assertEquals(600, bag.subtotal)
        assertFalse(bag.ready)
    }
}
