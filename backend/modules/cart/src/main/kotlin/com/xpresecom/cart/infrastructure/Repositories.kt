package com.xpresecom.cart.infrastructure

import com.xpresecom.cart.domain.CartItem
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query
import java.util.UUID

interface CartItemRepository : JpaRepository<CartItem, UUID> {
    fun findByUserIdOrderByCreatedAt(userId: UUID): List<CartItem>
    fun findByUserIdAndProductIdAndColourAndSize(userId: UUID, productId: UUID, colour: String, size: String): CartItem?
    fun countByUserId(userId: UUID): Long

    @Modifying
    @Query("delete from CartItem i where i.userId = :userId")
    fun deleteAllForUser(userId: UUID): Int
}
