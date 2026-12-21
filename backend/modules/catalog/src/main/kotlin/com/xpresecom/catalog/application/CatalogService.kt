package com.xpresecom.catalog.application

import com.xpresecom.catalog.api.CatalogApi
import com.xpresecom.catalog.api.CatalogTaxonomy
import com.xpresecom.catalog.api.ColourView
import com.xpresecom.catalog.api.ImageView
import com.xpresecom.catalog.api.ProductView
import com.xpresecom.catalog.api.RatingView
import com.xpresecom.catalog.domain.Colour
import com.xpresecom.catalog.domain.Product
import com.xpresecom.catalog.domain.ProductImage
import com.xpresecom.catalog.domain.ProductStatus
import com.xpresecom.catalog.infrastructure.ProductImageRepository
import com.xpresecom.catalog.infrastructure.ProductRepository
import com.xpresecom.platform.DomainException
import com.xpresecom.platform.FieldValidationException
import com.xpresecom.platform.Ids
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

class ProductNotFoundException : DomainException(HttpStatus.NOT_FOUND, "Not found", "This product doesn't exist or is no longer listed.")

/** Raw vendor input; every rule is checked in [CatalogService.create] so all problems come back together. */
data class NewProduct(
    val brand: String?,
    val name: String?,
    val description: String?,
    val department: String?,
    val category: String?,
    val price: Int?,
    val mrp: Int?,
    val sizes: List<String>?,
    val colours: List<ColourView>?,
    val tryOnReady: Boolean?,
)

/** An uploaded file as received; its real type is decided from its bytes, not the client's claim. */
class UploadedImage(val bytes: ByteArray)

class StoredImage(val contentType: String, val bytes: ByteArray)

data class ProductQuery(val department: String? = null, val category: String? = null, val q: String? = null)

@Service
class CatalogService(
    private val products: ProductRepository,
    private val images: ProductImageRepository,
    private val clock: Clock,
) : CatalogApi {

    @Transactional(readOnly = true)
    override fun activeProducts(): List<ProductView> = views(products.findByStatusOrderByCreatedAtDesc(ProductStatus.ACTIVE))

    @Transactional(readOnly = true)
    override fun findActive(ids: Collection<UUID>): List<ProductView> =
        if (ids.isEmpty()) emptyList() else views(products.findByIdInAndStatus(ids, ProductStatus.ACTIVE))

    @Transactional
    override fun updateRating(productId: UUID, average: Double?, count: Int) {
        val product = products.findById(productId).orElseThrow { ProductNotFoundException() }
        product.ratingAverage = average
        product.ratingCount = count
        product.updatedAt = clock.instant()
    }

    /** Case-insensitive department/category match; every search word must appear in brand, name, category or description. */
    @Transactional(readOnly = true)
    fun search(query: ProductQuery): List<ProductView> {
        val terms = query.q.orEmpty().lowercase().split(Regex("\\s+")).filter { it.isNotBlank() }
        fun eq(value: String, wanted: String?) = wanted.isNullOrBlank() || value.equals(wanted.trim(), ignoreCase = true)
        return activeProducts().filter { p ->
            val text = "${p.brand} ${p.name} ${p.category} ${p.description.orEmpty()}".lowercase()
            eq(p.department, query.department) && eq(p.category, query.category) && terms.all { it in text }
        }
    }

    @Transactional(readOnly = true)
    fun get(id: UUID): ProductView =
        products.findById(id).filter { it.status == ProductStatus.ACTIVE }.map { views(listOf(it)).single() }.orElseThrow { ProductNotFoundException() }

    @Transactional(readOnly = true)
    fun vendorProducts(vendorId: UUID): List<ProductView> = views(products.findByVendorIdOrderByCreatedAtDesc(vendorId))

    @Transactional
    fun create(vendorId: UUID, input: NewProduct): ProductView {
        val errors = linkedMapOf<String, String>()
        fun text(field: String, value: String?, max: Int, required: Boolean = true): String? {
            val v = value?.trim()?.replace(Regex("\\s+"), " ")?.ifEmpty { null }
            when {
                v == null && required -> errors[field] = "Required."
                v != null && v.length > max -> errors[field] = "Use at most $max characters."
            }
            return v
        }
        val brand = text("brand", input.brand, 80)
        val name = text("name", input.name, 120)
        val description = input.description?.trim()?.ifEmpty { null }?.also { if (it.length > 2000) errors["description"] = "Use at most 2000 characters." }
        val department = CatalogTaxonomy.DEPARTMENTS.firstOrNull { it.equals(input.department?.trim(), ignoreCase = true) }
            ?: null.also { errors["department"] = "Choose one of: ${CatalogTaxonomy.DEPARTMENTS.joinToString()}." }
        val category = CatalogTaxonomy.CATEGORIES.firstOrNull { it.equals(input.category?.trim(), ignoreCase = true) }
            ?: null.also { errors["category"] = "Choose one of: ${CatalogTaxonomy.CATEGORIES.joinToString()}." }
        val price = input.price
        when {
            price == null -> errors["price"] = "Required."
            price !in 1..10_000_000 -> errors["price"] = "Enter a price between ₹1 and ₹1,00,00,000."
        }
        val mrp = input.mrp ?: price
        if (mrp != null && price != null && "price" !in errors && mrp < price) errors["mrp"] = "MRP must be at least the price."
        if (mrp != null && mrp > 10_000_000) errors["mrp"] = "Enter an MRP up to ₹1,00,00,000."
        val sizes = input.sizes.orEmpty().map { it.trim().uppercase() }.distinct()
        when {
            sizes.isEmpty() -> errors["sizes"] = "Choose at least one size."
            sizes.any { it !in CatalogTaxonomy.SIZES } -> errors["sizes"] = "Sizes must be from ${CatalogTaxonomy.SIZES.joinToString()}."
        }
        val colours = input.colours.orEmpty().map { ColourView(it.name.trim(), it.hex.trim().uppercase()) }
        when {
            colours.isEmpty() -> errors["colours"] = "Add at least one colour."
            colours.size > 8 -> errors["colours"] = "Add at most 8 colours."
            colours.any { it.name.isEmpty() || it.name.length > 30 } -> errors["colours"] = "Each colour needs a name of up to 30 characters."
            colours.any { !it.hex.matches(Regex("^#[0-9A-F]{6}$")) } -> errors["colours"] = "Colours must be hex codes like #A8B89E."
            colours.map { it.name.lowercase() }.distinct().size != colours.size -> errors["colours"] = "Colour names must be different."
        }
        if (errors.isNotEmpty()) throw FieldValidationException(errors)

        val now = clock.instant()
        val product = products.save(
            Product(
                id = Ids.uuidV7(clock), vendorId = vendorId, brand = brand!!, name = name!!, description = description,
                department = department!!, category = category!!, price = price!!, mrp = mrp!!,
                colours = colours.map { Colour(it.name, it.hex) }.toMutableList(), sizes = sizes.toMutableList(),
                tryOnReady = input.tryOnReady ?: false, createdAt = now, updatedAt = now,
            )
        )
        return views(listOf(product)).single()
    }

    /** Adds photos to one of the vendor's own products, after any it already has. */
    @Transactional
    fun addImages(vendorId: UUID, productId: UUID, files: List<UploadedImage>): ProductView {
        val product = products.findById(productId).filter { it.vendorId == vendorId }.orElseThrow { ProductNotFoundException() }
        val existing = images.countByProductId(productId)
        val errors = linkedMapOf<String, String>()
        when {
            files.isEmpty() -> errors["images"] = "Choose at least one image."
            existing + files.size > MAX_IMAGES -> errors["images"] = "A product can have at most $MAX_IMAGES images (it has $existing)."
        }
        val typed = files.mapIndexed { i, f ->
            val type = sniffImageType(f.bytes)
            when {
                f.bytes.size > MAX_IMAGE_BYTES -> errors["images"] = "Image ${i + 1} is over 2 MB."
                type == null -> errors["images"] = "Image ${i + 1} isn't a JPEG, PNG or WebP image."
            }
            type to f.bytes
        }
        if (errors.isNotEmpty()) throw FieldValidationException(errors)

        var position = images.maxPosition(productId)
        val now = clock.instant()
        typed.forEach { (type, bytes) -> images.save(ProductImage(Ids.uuidV7(clock), productId, ++position, type!!, bytes, now)) }
        product.updatedAt = now
        return views(listOf(product)).single()
    }

    /** Public: photos of active products only. */
    @Transactional(readOnly = true)
    fun image(productId: UUID, imageId: UUID): StoredImage {
        val image = images.findById(imageId).filter { it.productId == productId }.orElseThrow { ProductNotFoundException() }
        products.findById(productId).filter { it.status == ProductStatus.ACTIVE }.orElseThrow { ProductNotFoundException() }
        return StoredImage(image.contentType, image.data)
    }

    /** Builds views for many products with one query for their image ids. */
    private fun views(list: List<Product>): List<ProductView> {
        val imagesByProduct = if (list.isEmpty()) emptyMap()
        else images.findByProductIdInOrderByPosition(list.map { it.id }).groupBy { it.productId }
        return list.map { p ->
            p.toView(imagesByProduct[p.id].orEmpty().map { ImageView(it.id, "/api/v1/products/${p.id}/images/${it.id}") })
        }
    }

    companion object {
        const val MAX_IMAGES = 5
        const val MAX_IMAGE_BYTES = 2 * 1024 * 1024

        /** JPEG, PNG or WebP by magic number; anything else (SVG, HTML, GIF...) is refused. */
        fun sniffImageType(b: ByteArray): String? = when {
            b.size >= 3 && b[0] == 0xFF.toByte() && b[1] == 0xD8.toByte() && b[2] == 0xFF.toByte() -> "image/jpeg"
            b.size >= 8 && b.copyOfRange(0, 8).contentEquals(byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)) -> "image/png"
            b.size >= 12 && String(b, 0, 4, Charsets.US_ASCII) == "RIFF" && String(b, 8, 4, Charsets.US_ASCII) == "WEBP" -> "image/webp"
            else -> null
        }
    }

    private fun Product.toView(images: List<ImageView>) = ProductView(
        id, brand, name, description, department, category, price, mrp,
        colours.map { ColourView(it.name, it.hex) },
        sizes.sortedBy { CatalogTaxonomy.SIZES.indexOf(it) }, tryOnReady,
        ratingAverage?.takeIf { ratingCount > 0 }?.let { RatingView(it, ratingCount) },
        images,
    )
}
