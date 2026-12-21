package com.xpresecom.catalog.api

import java.util.UUID

/** Public contract of the catalog module: what other modules (e.g. the assistant) may read. */
interface CatalogApi {
    /** Every active product, newest first. */
    fun activeProducts(): List<ProductView>

    fun findActive(ids: Collection<UUID>): List<ProductView>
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
    val CATEGORIES = listOf("Dresses", "Ethnic wear", "Workwear", "Knitwear", "Coats & jackets", "Shoes", "Bags", "Accessories")
    val SIZES = listOf("XS", "S", "M", "L", "XL", "XXL")
}
