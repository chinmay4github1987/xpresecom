package db.migration

import com.xpresecom.platform.Ids
import org.flywaydb.core.api.migration.BaseJavaMigration
import org.flywaydb.core.api.migration.Context
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/**
 * Attaches illustrations to the sample products seeded in V4 and V9 (they belong to no vendor, so nobody could
 * upload photos for them). Images are bundled under seed/product-images and listed in its manifest.txt;
 * they are drawn by backend/tools/generate_seed_images.py. Products that are missing or already have
 * photos are left alone.
 */
@Suppress("ClassName")
class V10__seed_product_images : BaseJavaMigration() {

    override fun migrate(context: Context) {
        val loader = javaClass.classLoader
        val manifest = loader.getResourceAsStream("$ROOT/manifest.txt")?.bufferedReader()?.readLines()
            ?: error("$ROOT/manifest.txt is missing from the classpath")
        val byProduct = manifest.map { it.trim() }.filter { it.isNotEmpty() && !it.startsWith("#") }
            .map { line -> line.split(Regex("\\s+")).let { (id, file) -> UUID.fromString(id) to file } }
            .groupBy({ it.first }, { it.second })

        val conn = context.connection
        val now = Timestamp.from(Instant.now())
        conn.prepareStatement(
            "SELECT (SELECT count(*) FROM catalog.products WHERE id = ?), (SELECT count(*) FROM catalog.product_images WHERE product_id = ?)",
        ).use { check ->
            conn.prepareStatement(
                "INSERT INTO catalog.product_images (id, product_id, position, content_type, data, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            ).use { insert ->
                for ((productId, files) in byProduct) {
                    check.setObject(1, productId)
                    check.setObject(2, productId)
                    val (exists, images) = check.executeQuery().use { rs -> rs.next(); rs.getInt(1) to rs.getInt(2) }
                    if (exists == 0 || images > 0) continue
                    files.forEachIndexed { position, file ->
                        val bytes = loader.getResourceAsStream("$ROOT/$productId/$file")?.use { it.readBytes() }
                            ?: error("$ROOT/$productId/$file is missing from the classpath")
                        insert.setObject(1, Ids.uuidV7())
                        insert.setObject(2, productId)
                        insert.setInt(3, position)
                        insert.setString(4, contentType(file))
                        insert.setBytes(5, bytes)
                        insert.setTimestamp(6, now)
                        insert.addBatch()
                    }
                }
                insert.executeBatch()
            }
        }
    }

    private companion object {
        const val ROOT = "seed/product-images"

        fun contentType(file: String) = when (file.substringAfterLast('.').lowercase()) {
            "webp" -> "image/webp"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            else -> error("Unsupported seed image $file")
        }
    }
}
