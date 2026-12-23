package db.migration

import com.xpresecom.platform.Ids
import java.sql.Connection
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/**
 * The sample products' photos bundled under seed/product-images, listed in its manifest.txt (written by
 * backend/tools/prepare_seed_photos.py). Shared by the migrations that attach (V10) and replace (V12) them.
 */
internal object SeedProductImages {
    private const val ROOT = "seed/product-images"

    /** Product id to its image files, in display (colour) order. */
    fun manifest(): Map<UUID, List<String>> {
        val lines = loader().getResourceAsStream("$ROOT/manifest.txt")?.bufferedReader()?.readLines()
            ?: error("$ROOT/manifest.txt is missing from the classpath")
        return lines.map { it.trim() }.filter { it.isNotEmpty() && !it.startsWith("#") }
            .map { line -> line.split(Regex("\\s+")).let { (id, file) -> UUID.fromString(id) to file } }
            .groupBy({ it.first }, { it.second })
    }

    /** Inserts the product's images as new rows (new ids, so cached URLs of earlier images are never reused). */
    fun insert(conn: Connection, productId: UUID, files: List<String>): List<UUID> {
        val now = Timestamp.from(Instant.now())
        val ids = files.map { Ids.uuidV7() }
        conn.prepareStatement(
            "INSERT INTO catalog.product_images (id, product_id, position, content_type, data, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        ).use { insert ->
            files.forEachIndexed { position, file ->
                insert.setObject(1, ids[position])
                insert.setObject(2, productId)
                insert.setInt(3, position)
                insert.setString(4, contentType(file))
                insert.setBytes(5, bytes(productId, file))
                insert.setTimestamp(6, now)
                insert.addBatch()
            }
            insert.executeBatch()
        }
        return ids
    }

    fun productExists(conn: Connection, productId: UUID): Boolean =
        conn.prepareStatement("SELECT 1 FROM catalog.products WHERE id = ?").use { st ->
            st.setObject(1, productId)
            st.executeQuery().use { it.next() }
        }

    /** Image ids of the product by position. */
    fun imageIds(conn: Connection, productId: UUID): List<UUID> =
        conn.prepareStatement("SELECT id FROM catalog.product_images WHERE product_id = ? ORDER BY position").use { st ->
            st.setObject(1, productId)
            st.executeQuery().use { rs -> buildList { while (rs.next()) add(rs.getObject(1, UUID::class.java)) } }
        }

    private fun bytes(productId: UUID, file: String): ByteArray =
        loader().getResourceAsStream("$ROOT/$productId/$file")?.use { it.readBytes() }
            ?: error("$ROOT/$productId/$file is missing from the classpath")

    private fun contentType(file: String) = when (file.substringAfterLast('.').lowercase()) {
        "webp" -> "image/webp"
        "png" -> "image/png"
        "jpg", "jpeg" -> "image/jpeg"
        else -> error("Unsupported seed image $file")
    }

    private fun loader(): ClassLoader = SeedProductImages::class.java.classLoader
}
