package com.xpresecom.review.application

import com.xpresecom.catalog.api.CatalogApi
import com.xpresecom.customer.api.CustomerApi
import com.xpresecom.identity.api.IdentityApi
import com.xpresecom.order.api.OrderApi
import com.xpresecom.platform.DomainException
import com.xpresecom.platform.FieldValidationException
import com.xpresecom.platform.Ids
import com.xpresecom.review.domain.Review
import com.xpresecom.review.infrastructure.ReviewRepository
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Instant
import java.util.UUID
import kotlin.math.roundToInt

class ReviewNotFoundException(detail: String) : DomainException(HttpStatus.NOT_FOUND, "Not found", detail)

data class ReviewView(
    val id: UUID,
    val rating: Int,
    val comment: String,
    val author: String,
    val city: String?,
    /** The size the reviewer received, when they bought it here. */
    val verifiedSize: String?,
    val mine: Boolean,
    val createdAt: Instant,
    val edited: Boolean,
)

/** `histogram[0]` counts 5-star reviews, down to `histogram[4]` for 1 star. */
data class ReviewSummary(val average: Double?, val count: Int, val histogram: List<Int>)

data class ProductReviews(val summary: ReviewSummary, val reviews: List<ReviewView>)

@Service
class ReviewService(
    private val reviews: ReviewRepository,
    private val catalog: CatalogApi,
    private val identity: IdentityApi,
    private val customers: CustomerApi,
    private val orders: OrderApi,
    private val clock: Clock,
) {

    @Transactional(readOnly = true)
    fun forProduct(productId: UUID, viewer: UUID?): ProductReviews {
        requireListed(productId)
        return ProductReviews(summary(productId), reviews.findByProductIdOrderByUpdatedAtDesc(productId).take(MAX_LISTED).map { it.view(viewer) })
    }

    /** Creates the viewer's review of this product, or edits it if they wrote one before. */
    @Transactional
    fun write(productId: UUID, userId: UUID, rating: Int?, comment: String?): ProductReviews {
        val errors = mutableMapOf<String, String>()
        if (rating == null || rating !in 1..5) errors["rating"] = "Choose from 1 to 5 stars."
        val text = comment?.trim()?.replace(Regex("[ \\t]+"), " ").orEmpty()
        when {
            text.length < MIN_COMMENT -> errors["comment"] = "Tell other shoppers a little more (at least $MIN_COMMENT characters)."
            text.length > MAX_COMMENT -> errors["comment"] = "Keep it under $MAX_COMMENT characters."
        }
        if (errors.isNotEmpty()) throw FieldValidationException(errors)
        requireListed(productId)

        val now = clock.instant()
        val contact = identity.contact(userId) ?: throw ReviewNotFoundException("Your account wasn't found.")
        val review = reviews.findByProductIdAndUserId(productId, userId)
            ?: Review(Ids.uuidV7(clock), productId, userId, rating!!, text, "", null, null, now, now)
        review.rating = rating!!
        review.comment = text
        review.authorName = displayName(contact.fullName)
        review.authorCity = customers.city(userId)
        review.verifiedSize = orders.deliveredSize(userId, productId)
        review.updatedAt = now
        reviews.saveAndFlush(review)
        refreshRating(productId)
        return forProduct(productId, userId)
    }

    @Transactional
    fun delete(productId: UUID, userId: UUID): ProductReviews {
        val review = reviews.findByProductIdAndUserId(productId, userId) ?: throw ReviewNotFoundException("You haven't reviewed this product.")
        reviews.delete(review)
        reviews.flush()
        refreshRating(productId)
        return forProduct(productId, userId)
    }

    private fun requireListed(productId: UUID) {
        if (catalog.findActive(listOf(productId)).isEmpty()) throw ReviewNotFoundException("This product doesn't exist or is no longer listed.")
    }

    private fun summary(productId: UUID): ReviewSummary {
        val counts = reviews.histogram(productId).associate { it.rating to it.count.toInt() }
        val count = counts.values.sum()
        val average = if (count == 0) null else (counts.entries.sumOf { it.key * it.value }.toDouble() / count * 10).roundToInt() / 10.0
        return ReviewSummary(average, count, (5 downTo 1).map { counts[it] ?: 0 })
    }

    private fun refreshRating(productId: UUID) {
        val s = summary(productId)
        catalog.updateRating(productId, s.average, s.count)
    }

    private fun Review.view(viewer: UUID?) = ReviewView(
        id, rating, comment, authorName, authorCity, verifiedSize, viewer == userId, createdAt, updatedAt.isAfter(createdAt),
    )

    companion object {
        const val MIN_COMMENT = 10
        const val MAX_COMMENT = 1000
        const val MAX_LISTED = 50

        /** "Asha Rao" -> "Asha R.": a full surname is not published. */
        fun displayName(fullName: String): String {
            val parts = fullName.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
            return when {
                parts.isEmpty() -> "XpresEcom shopper"
                parts.size == 1 -> parts[0].take(40)
                else -> "${parts.first().take(40)} ${parts.last().first().uppercaseChar()}."
            }
        }
    }
}
