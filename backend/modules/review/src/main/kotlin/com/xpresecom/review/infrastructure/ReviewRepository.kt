package com.xpresecom.review.infrastructure

import com.xpresecom.review.domain.Review
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Query
import java.util.UUID

interface RatingCount {
    val rating: Int
    val count: Long
}

interface ReviewRepository : JpaRepository<Review, UUID> {
    fun findByProductIdOrderByUpdatedAtDesc(productId: UUID): List<Review>
    fun findByProductIdAndUserId(productId: UUID, userId: UUID): Review?

    @Query("select r.rating as rating, count(r) as count from Review r where r.productId = :productId group by r.rating")
    fun histogram(productId: UUID): List<RatingCount>
}
