package com.xpresecom.catalog

import com.xpresecom.catalog.api.ColourView
import com.xpresecom.catalog.application.CatalogService
import com.xpresecom.catalog.application.NewProduct
import com.xpresecom.catalog.application.ProductQuery
import com.xpresecom.catalog.domain.Colour
import com.xpresecom.catalog.domain.Product
import com.xpresecom.catalog.domain.ProductStatus
import com.xpresecom.catalog.infrastructure.ProductImageRepository
import com.xpresecom.catalog.infrastructure.ProductRepository
import com.xpresecom.catalog.application.UploadedImage
import com.xpresecom.catalog.application.ProductNotFoundException
import com.xpresecom.catalog.domain.ProductImage
import io.mockk.verify
import java.util.Optional
import com.xpresecom.platform.FieldValidationException
import io.mockk.every
import io.mockk.mockk
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

class CatalogServiceTest {
    private val now = Instant.parse("2026-12-21T06:00:00Z")
    private val products = mockk<ProductRepository>()
    private val images = mockk<ProductImageRepository>(relaxed = true)
    private val service = CatalogService(products, images, Clock.fixed(now, ZoneOffset.UTC))
    private val vendor = UUID.randomUUID()

    private fun product(name: String, department: String, category: String, brand: String = "Chhaap") = Product(
        UUID.randomUUID(), null, brand, name, null, department, category, 999, 1999,
        mutableListOf(Colour("Ivory", "#EFE7D6")), mutableListOf("L", "S"), createdAt = now, updatedAt = now,
    )

    private val valid = NewProduct(
        brand = " Fabindia ", name = "Cotton   kurta", description = null, department = "women", category = "ethnic wear",
        price = 1299, mrp = 1999, sizes = listOf("m", "S", "M"), colours = listOf(ColourView("Indigo", "#33457a")), tryOnReady = null,
    )

    init {
        every { products.save(any()) } answers { firstArg() }
        every { images.findByProductIdInOrderByPosition(any()) } returns emptyList()
        every { images.save(any()) } answers { firstArg() }
        every { products.findByStatusOrderByCreatedAtDesc(ProductStatus.ACTIVE) } returns listOf(
            product("Block-print kurta set", "Women", "Ethnic wear"),
            product("Linen wrap midi dress", "Women", "Dresses", brand = "Meher Studio"),
            product("Oxford shirt", "Men", "Workwear", brand = "Allen Solly"),
        )
    }

    @Test
    fun `search filters by department, category and every search word, ignoring case`() {
        assertEquals(2, service.search(ProductQuery(department = "women")).size)
        assertEquals(listOf("Oxford shirt"), service.search(ProductQuery(category = "WORKWEAR")).map { it.name })
        assertEquals(listOf("Block-print kurta set"), service.search(ProductQuery(q = "chhaap  KURTA")).map { it.name })
        assertEquals(emptyList<Any>(), service.search(ProductQuery(q = "kurta shirt")))
    }

    @Test
    fun `sizes come back in size order`() {
        assertEquals(listOf("S", "L"), service.search(ProductQuery(q = "kurta")).single().sizes)
    }

    @Test
    fun `create normalises a vendor's input`() {
        val created = service.create(vendor, valid)
        assertEquals("Fabindia", created.brand)
        assertEquals("Cotton kurta", created.name)
        assertEquals("Women", created.department)
        assertEquals("Ethnic wear", created.category)
        assertEquals(listOf("S", "M"), created.sizes)
        assertEquals("#33457A", created.colours.single().hex)
        assertNull(created.rating)
    }

    @Test
    fun `kids' ages and UK shoe sizes are accepted and kept in run order`() {
        assertEquals(listOf("4Y", "10Y"), service.create(vendor, valid.copy(sizes = listOf("10y", "4Y"))).sizes)
        assertEquals(listOf("UK6", "UK10"), service.create(vendor, valid.copy(sizes = listOf("uk10", "UK6"))).sizes)
        assertThrows<FieldValidationException> { service.create(vendor, valid.copy(sizes = listOf("UK12"))) }
    }

    @Test
    fun `missing MRP defaults to the price`() {
        assertEquals(1299, service.create(vendor, valid.copy(mrp = null)).mrp)
    }

    @Test
    fun `every problem is reported at once, per field`() {
        val ex = assertThrows<FieldValidationException> {
            service.create(vendor, NewProduct(" ", null, null, "Pets", null, 500, 400, listOf("XXXL"), listOf(ColourView("Red", "red")), null))
        }
        assertEquals(
            setOf("brand", "name", "department", "category", "mrp", "sizes", "colours"),
            ex.fieldErrors.keys,
        )
        assertEquals("MRP must be at least the price.", ex.fieldErrors["mrp"])
    }

    private val jpeg = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 0xE0.toByte(), 1, 2)
    private val png = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0)
    private val webp = "RIFF\u0000\u0000\u0000\u0000WEBPVP8 ".toByteArray(Charsets.ISO_8859_1)

    @Test
    fun `image types are decided by their bytes`() {
        assertEquals("image/jpeg", CatalogService.sniffImageType(jpeg))
        assertEquals("image/png", CatalogService.sniffImageType(png))
        assertEquals("image/webp", CatalogService.sniffImageType(webp))
        assertNull(CatalogService.sniffImageType("<svg onload=alert(1)>".toByteArray()))
        assertNull(CatalogService.sniffImageType("GIF89a".toByteArray()))
        assertNull(CatalogService.sniffImageType(ByteArray(0)))
    }

    @Test
    fun `a vendor adds photos to their own product after the existing ones`() {
        val own = product("Kurta", "Women", "Ethnic wear").let {
            Product(it.id, vendor, it.brand, it.name, null, it.department, it.category, 999, 999, it.colours, it.sizes, createdAt = now, updatedAt = now)
        }
        every { products.findById(own.id) } returns Optional.of(own)
        every { images.countByProductId(own.id) } returns 1
        every { images.maxPosition(own.id) } returns 0
        val saved = mutableListOf<ProductImage>()
        every { images.save(capture(saved)) } answers { firstArg() }

        service.addImages(vendor, own.id, listOf(UploadedImage(png), UploadedImage(jpeg)))

        assertEquals(listOf(1 to "image/png", 2 to "image/jpeg"), saved.map { it.position to it.contentType })
    }

    @Test
    fun `photos are refused for someone else's product, over the limit, too big or not an image`() {
        val other = product("Kurta", "Women", "Ethnic wear") // vendorId null: not this vendor's
        every { products.findById(other.id) } returns Optional.of(other)
        assertThrows<ProductNotFoundException> { service.addImages(vendor, other.id, listOf(UploadedImage(jpeg))) }

        val own = Product(UUID.randomUUID(), vendor, "B", "N", null, "Women", "Dresses", 1, 1, mutableListOf(), mutableListOf(), createdAt = now, updatedAt = now)
        every { products.findById(own.id) } returns Optional.of(own)
        every { images.countByProductId(own.id) } returns 4
        fun refused(vararg files: ByteArray) =
            assertThrows<FieldValidationException> { service.addImages(vendor, own.id, files.map { UploadedImage(it) }) }.fieldErrors["images"]
        assertEquals("A product can have at most 5 images (it has 4).", refused(jpeg, png))
        assertEquals("Image 1 isn't a JPEG, PNG or WebP image.", refused("<svg/>".toByteArray()))
        assertEquals("Image 1 is over 2 MB.", refused(jpeg + ByteArray(2 * 1024 * 1024)))
        verify(exactly = 0) { images.save(any()) }
    }
}
