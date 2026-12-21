package com.xpresecom.review.domain

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import jakarta.persistence.Version
import java.time.Instant
import java.util.UUID

@Entity
@Table(name = "reviews", schema = "reviews")
class Review(
    @Id val id: UUID,
    @Column(name = "product_id", nullable = false) val productId: UUID,
    @Column(name = "user_id", nullable = false) val userId: UUID,
    @Column(nullable = false) var rating: Int,
    @Column(nullable = false) var comment: String,
    @Column(name = "author_name", nullable = false) var authorName: String,
    @Column(name = "author_city") var authorCity: String?,
    @Column(name = "verified_size") var verifiedSize: String?,
    @Column(name = "created_at", nullable = false) val createdAt: Instant,
    @Column(name = "updated_at", nullable = false) var updatedAt: Instant,
    @Version var version: Long? = null,
)
