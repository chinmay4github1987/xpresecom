package com.xpresecom.cart.domain

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant
import java.util.UUID

/** One product, colour and size in a customer's bag. */
@Entity
@Table(name = "items", schema = "cart")
class CartItem(
    @Id val id: UUID,
    @Column(name = "user_id", nullable = false) val userId: UUID,
    @Column(name = "product_id", nullable = false) val productId: UUID,
    @Column(nullable = false) val colour: String,
    @Column(nullable = false) val size: String,
    @Column(nullable = false) var quantity: Int,
    @Column(name = "created_at", nullable = false) val createdAt: Instant,
    @Column(name = "updated_at", nullable = false) var updatedAt: Instant,
)
