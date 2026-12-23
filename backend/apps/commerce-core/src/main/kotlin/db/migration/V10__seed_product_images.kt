package db.migration

import org.flywaydb.core.api.migration.BaseJavaMigration
import org.flywaydb.core.api.migration.Context

/**
 * Attaches photos to the sample products seeded in V4 and V9 (they belong to no vendor, so nobody could
 * upload photos for them). Products that are missing or already have photos are left alone.
 * The bundled images are listed in seed/product-images/manifest.txt (see [SeedProductImages]).
 */
@Suppress("ClassName")
class V10__seed_product_images : BaseJavaMigration() {

    override fun migrate(context: Context) {
        val conn = context.connection
        for ((productId, files) in SeedProductImages.manifest()) {
            if (!SeedProductImages.productExists(conn, productId)) continue
            if (SeedProductImages.imageIds(conn, productId).isNotEmpty()) continue
            SeedProductImages.insert(conn, productId, files)
        }
    }
}
