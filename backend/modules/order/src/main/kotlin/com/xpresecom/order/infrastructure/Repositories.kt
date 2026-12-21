package com.xpresecom.order.infrastructure

import com.xpresecom.order.domain.Order
import com.xpresecom.order.domain.OrderStatus
import org.springframework.data.jpa.repository.JpaRepository
import java.util.UUID

interface OrderRepository : JpaRepository<Order, UUID> {
    fun findByUserIdAndIdempotencyKey(userId: UUID, idempotencyKey: String): Order?
    fun findByUserIdOrderByPlacedAtDesc(userId: UUID): List<Order>
    fun findByStatusInOrderByPlacedAtAsc(statuses: Collection<OrderStatus>): List<Order>
    fun findByUserIdAndStatusOrderByPlacedAtDesc(userId: UUID, status: OrderStatus): List<Order>
}
