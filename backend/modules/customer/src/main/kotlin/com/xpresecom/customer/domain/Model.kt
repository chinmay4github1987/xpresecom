package com.xpresecom.customer.domain

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.EnumType
import jakarta.persistence.Enumerated
import jakarta.persistence.Id
import jakarta.persistence.Table
import jakarta.persistence.Version
import java.time.Instant
import java.util.UUID

/** Matches the size run used across the catalog. */
enum class ClothingSize { XS, S, M, L, XL, XXL }

/**
 * Shopping preferences of a customer. Keyed by the identity user id (the access token's subject);
 * no foreign key across schemas, so the customer module stays independent of identity's tables.
 */
@Entity
@Table(name = "profiles", schema = "customer")
class CustomerProfile(
    @Id @Column(name = "user_id") val userId: UUID,
    @Enumerated(EnumType.STRING) @Column(name = "preferred_size") var preferredSize: ClothingSize? = null,
    var city: String? = null,
    @Column(name = "created_at", nullable = false) val createdAt: Instant,
    @Column(name = "updated_at", nullable = false) var updatedAt: Instant,
    @Version var version: Long? = null, // null until first saved, so Spring Data persists rather than merges
)
