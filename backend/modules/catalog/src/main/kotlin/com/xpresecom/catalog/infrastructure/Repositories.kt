package com.xpresecom.catalog.infrastructure

import com.xpresecom.catalog.domain.Product
import com.xpresecom.catalog.domain.ProductImage
import com.xpresecom.catalog.domain.ProductStatus
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Query
import java.util.UUID

interface ProductRepository : JpaRepository<Product, UUID> {
    fun findByStatusOrderByCreatedAtDesc(status: ProductStatus): List<Product>
    fun findByVendorIdOrderByCreatedAtDesc(vendorId: UUID): List<Product>
    fun findByIdInAndStatus(ids: Collection<UUID>, status: ProductStatus): List<Product>
}

/** Image metadata without the bytes, for building product listings. */
interface ProductImageRef {
    val id: UUID
    val productId: UUID
    val position: Int
}

interface ProductImageRepository : JpaRepository<ProductImage, UUID> {
    fun findByProductIdInOrderByPosition(productIds: Collection<UUID>): List<ProductImageRef>
    fun countByProductId(productId: UUID): Int

    @Query("select coalesce(max(i.position), -1) from ProductImage i where i.productId = :productId")
    fun maxPosition(productId: UUID): Int
}
