package com.xpresecom.review

import com.xpresecom.catalog.api.CatalogApi
import com.xpresecom.catalog.api.ProductView
import com.xpresecom.customer.api.CustomerApi
import com.xpresecom.identity.api.IdentityApi
import com.xpresecom.identity.api.UserContact
import com.xpresecom.order.api.OrderApi
import com.xpresecom.platform.FieldValidationException
import com.xpresecom.review.application.ReviewService
import com.xpresecom.review.domain.Review
import com.xpresecom.review.infrastructure.RatingCount
import com.xpresecom.review.infrastructure.ReviewRepository
import io.mockk.every
import io.mockk.mockk
import io.mockk.slot
import io.mockk.verify
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

class ReviewServiceTest {
    private val repo = mockk<ReviewRepository>(relaxed = true)
    private val catalog = mockk<CatalogApi>(relaxed = true)
    private val identity = mockk<IdentityApi>()
    private val customers = mockk<CustomerApi>()
    private val orders = mockk<OrderApi>()
    private val clock = Clock.fixed(Instant.parse("2026-12-21T10:00:00Z"), ZoneOffset.UTC)
    private val service = ReviewService(repo, catalog, identity, customers, orders, clock)
    private val product = UUID.randomUUID()
    private val user = UUID.randomUUID()

    private fun count(r: Int, c: Long) = object : RatingCount { override val rating = r; override val count = c }

    init {
        every { catalog.findActive(listOf(product)) } returns listOf(mockk<ProductView>())
        every { identity.contact(user) } returns UserContact("Asha Kumari Rao", "asha@example.in", null, false)
        every { customers.city(user) } returns "Pune"
        every { orders.deliveredSize(user, product) } returns "M"
        every { repo.findByProductIdAndUserId(product, user) } returns null
    }

    @Test
    fun `a review is signed with the profile and the size received, and the rating is recomputed`() {
        val saved = slot<Review>()
        every { repo.saveAndFlush(capture(saved)) } answers { saved.captured }
        every { repo.histogram(product) } returns listOf(count(5, 2), count(4, 1))
        every { repo.findByProductIdOrderByUpdatedAtDesc(product) } answers { listOf(saved.captured) }

        val result = service.write(product, user, 5, "  Fits   true to size, lovely fabric. ")

        assertEquals("Fits true to size, lovely fabric.", saved.captured.comment)
        assertEquals("Asha R.", saved.captured.authorName)
        assertEquals("Pune", saved.captured.authorCity)
        assertEquals("M", saved.captured.verifiedSize)
        assertEquals(4.7, result.summary.average)
        assertEquals(listOf(2, 1, 0, 0, 0), result.summary.histogram)
        assertTrue(result.reviews.single().mine)
        verify { catalog.updateRating(product, 4.7, 3) }
    }

    @Test
    fun `stars out of range and a too-short comment are refused together`() {
        val ex = assertThrows<FieldValidationException> { service.write(product, user, 6, "ok") }
        assertEquals(setOf("rating", "comment"), ex.fieldErrors.keys)
    }

    @Test
    fun `only first name and initial are published`() {
        assertEquals("Ravi", ReviewService.displayName(" Ravi "))
        assertEquals("Meera S.", ReviewService.displayName("Meera  Shah"))
        assertEquals("XpresEcom shopper", ReviewService.displayName("  "))
    }
}
