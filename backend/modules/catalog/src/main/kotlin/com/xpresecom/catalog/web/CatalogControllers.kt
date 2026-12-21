package com.xpresecom.catalog.web

import com.xpresecom.catalog.api.ColourView
import com.xpresecom.catalog.api.ProductView
import com.xpresecom.catalog.application.CatalogService
import com.xpresecom.catalog.application.NewProduct
import com.xpresecom.catalog.application.ProductQuery
import com.xpresecom.catalog.application.UploadedImage
import org.springframework.http.CacheControl
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.multipart.MultipartFile
import java.time.Duration
import org.springframework.http.HttpStatus
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Public storefront reads. */
@RestController
@RequestMapping("/api/v1/products")
class ProductController(private val catalog: CatalogService) {

    @GetMapping
    fun search(
        @RequestParam(required = false) department: String?,
        @RequestParam(required = false) category: String?,
        @RequestParam(required = false) q: String?,
    ): List<ProductView> = catalog.search(ProductQuery(department, category, q))

    @GetMapping("/{id}")
    fun get(@PathVariable id: UUID): ProductView = catalog.get(id)

    /** Image ids never change content, so browsers and CDNs may cache them for good. */
    @GetMapping("/{id}/images/{imageId}")
    fun image(@PathVariable id: UUID, @PathVariable imageId: UUID): ResponseEntity<ByteArray> {
        val image = catalog.image(id, imageId)
        return ResponseEntity.ok()
            .contentType(MediaType.parseMediaType(image.contentType))
            .cacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable())
            .body(image.bytes)
    }
}

/** Every field is optional here so the service can report all problems at once as field errors. */
data class NewProductRequest(
    val brand: String? = null,
    val name: String? = null,
    val description: String? = null,
    val department: String? = null,
    val category: String? = null,
    val price: Int? = null,
    val mrp: Int? = null,
    val sizes: List<String>? = null,
    val colours: List<ColourView>? = null,
    val tryOnReady: Boolean? = null,
)

/** A vendor's own listings. Restricted to VENDOR_STAFF by the security config for every path under /api/v1/vendors/me. */
@RestController
@RequestMapping("/api/v1/vendors/me/products")
class VendorProductController(private val catalog: CatalogService) {

    @GetMapping
    fun mine(@AuthenticationPrincipal jwt: Jwt): List<ProductView> = catalog.vendorProducts(UUID.fromString(jwt.subject))

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun create(@AuthenticationPrincipal jwt: Jwt, @RequestBody req: NewProductRequest): ProductView =
        catalog.create(
            UUID.fromString(jwt.subject),
            NewProduct(req.brand, req.name, req.description, req.department, req.category, req.price, req.mrp, req.sizes, req.colours, req.tryOnReady),
        )

    /** multipart/form-data with one or more `images` parts; added after the product's existing photos. */
    @PostMapping("/{id}/images", consumes = [MediaType.MULTIPART_FORM_DATA_VALUE])
    fun addImages(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: UUID,
        @RequestParam("images", required = false) images: List<MultipartFile>?,
    ): ProductView = catalog.addImages(UUID.fromString(jwt.subject), id, images.orEmpty().map { UploadedImage(it.bytes) })
}
