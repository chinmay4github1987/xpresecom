package com.xpresecom.catalog.api

import java.util.UUID

/** Public contract of the catalog module: what other modules (e.g. the assistant) may read. */
interface CatalogApi {
    /** Every active product, newest first. */
    fun activeProducts(): List<ProductView>

    fun findActive(ids: Collection<UUID>): List<ProductView>

    /** Replaces the product's rating summary (owned by the review module); null average when there are no reviews. */
    fun updateRating(productId: UUID, average: Double?, count: Int)
}

data class ColourView(val name: String, val hex: String)

data class RatingView(val average: Double, val count: Int)

/** `url` is a path on the API (e.g. /api/v1/products/{id}/images/{imageId}); clients prefix the API origin. */
data class ImageView(val id: UUID, val url: String)

data class ProductView(
    val id: UUID,
    val brand: String,
    val name: String,
    val description: String?,
    val department: String,
    val category: String,
    val price: Int,
    val mrp: Int,
    val colours: List<ColourView>,
    val sizes: List<String>,
    val tryOnReady: Boolean,
    val rating: RatingView?,
    /** In display order; the first is the main photo. */
    val images: List<ImageView>,
)

/** Fixed lists shared by validation, the storefront filters and the vendor form. */
object CatalogTaxonomy {
    val DEPARTMENTS = listOf("Women", "Men", "Kids", "Beauty", "Home", "Studio")
    val CATEGORIES = listOf("Dresses", "Ethnic wear", "Casual wear", "Workwear", "Knitwear", "Coats & jackets", "Shoes", "Bags", "Accessories")

    /** Clothing, then kids' ages, then UK shoe sizes; listing order is display order. Kept in step with the DB check (V9). */
    val CLOTHING_SIZES = listOf("XS", "S", "M", "L", "XL", "XXL")
    val KIDS_SIZES = listOf("2Y", "4Y", "6Y", "8Y", "10Y", "12Y")
    val SHOE_SIZES = listOf("UK3", "UK4", "UK5", "UK6", "UK7", "UK8", "UK9", "UK10", "UK11")
    val SIZES = CLOTHING_SIZES + KIDS_SIZES + SHOE_SIZES
}
