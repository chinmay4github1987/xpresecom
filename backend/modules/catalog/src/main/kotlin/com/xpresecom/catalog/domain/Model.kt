package com.xpresecom.catalog.domain

import jakarta.persistence.CollectionTable
import jakarta.persistence.Column
import jakarta.persistence.ElementCollection
import jakarta.persistence.Embeddable
import jakarta.persistence.Entity
import jakarta.persistence.EnumType
import jakarta.persistence.Enumerated
import jakarta.persistence.FetchType
import jakarta.persistence.Id
import jakarta.persistence.JoinColumn
import jakarta.persistence.OrderColumn
import jakarta.persistence.Table
import jakarta.persistence.Version
import java.time.Instant
import java.util.UUID

enum class ProductStatus { ACTIVE, ARCHIVED }

@Embeddable
class Colour(
    @Column(nullable = false) var name: String,
    @Column(nullable = false) var hex: String,
)

@Entity
@Table(name = "products", schema = "catalog")
class Product(
    @Id val id: UUID,
    /** The vendor user who listed it; null for the platform's own sample products. */
    @Column(name = "vendor_id") val vendorId: UUID?,
    @Column(nullable = false) var brand: String,
    @Column(nullable = false) var name: String,
    var description: String?,
    @Column(nullable = false) var department: String,
    @Column(nullable = false) var category: String,
    /** Rupees, inclusive of taxes. */
    @Column(nullable = false) var price: Int,
    @Column(nullable = false) var mrp: Int,
    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "product_colours", schema = "catalog", joinColumns = [JoinColumn(name = "product_id")])
    @OrderColumn(name = "position")
    var colours: MutableList<Colour>,
    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "product_sizes", schema = "catalog", joinColumns = [JoinColumn(name = "product_id")])
    @OrderColumn(name = "position")
    @Column(name = "size", nullable = false)
    var sizes: MutableList<String>,
    @Column(name = "try_on_ready", nullable = false) var tryOnReady: Boolean = false,
    @Column(name = "rating_average") var ratingAverage: Double? = null,
    @Column(name = "rating_count", nullable = false) var ratingCount: Int = 0,
    @Enumerated(EnumType.STRING) @Column(nullable = false) var status: ProductStatus = ProductStatus.ACTIVE,
    @Column(name = "created_at", nullable = false) val createdAt: Instant,
    @Column(name = "updated_at", nullable = false) var updatedAt: Instant,
    @Version var version: Long? = null,
)

@Entity
@Table(name = "product_images", schema = "catalog")
class ProductImage(
    @Id val id: UUID,
    @Column(name = "product_id", nullable = false) val productId: UUID,
    @Column(nullable = false) val position: Int,
    @Column(name = "content_type", nullable = false) val contentType: String,
    @Column(nullable = false) val data: ByteArray,
    @Column(name = "created_at", nullable = false) val createdAt: Instant,
)
