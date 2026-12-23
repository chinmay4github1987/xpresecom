package db.migration

import org.flywaydb.core.api.migration.BaseJavaMigration
import org.flywaydb.core.api.migration.Context
import java.util.UUID

/**
 * Replaces the sample products' drawn illustrations with studio photos, and gives four of them invented
 * brand names (V4 had used real ones).
 *
 * Image URLs are cached as immutable per image id, so the photos get new ids rather than new bytes under the
 * old ones; order lines that captured an old image URL are pointed at the photo in the same position.
 * Only platform sample products (no vendor) are touched; a vendor's own photos never are.
 */
@Suppress("ClassName")
class V12__sample_product_photos : BaseJavaMigration() {

    override fun migrate(context: Context) {
        val conn = context.connection
        conn.prepareStatement("UPDATE catalog.products SET brand = ?, updated_at = now() WHERE id = ? AND vendor_id IS NULL").use { st ->
            for ((id, brand) in BRANDS) {
                st.setString(1, brand)
                st.setObject(2, UUID.fromString(id))
                st.addBatch()
            }
            st.executeBatch()
        }
        conn.prepareStatement("UPDATE orders.order_items SET brand = ? WHERE product_id = ?").use { st ->
            for ((id, brand) in BRANDS) {
                st.setString(1, brand)
                st.setObject(2, UUID.fromString(id))
                st.addBatch()
            }
            st.executeBatch()
        }

        for ((productId, files) in SeedProductImages.manifest()) {
            val sample = conn.prepareStatement("SELECT 1 FROM catalog.products WHERE id = ? AND vendor_id IS NULL").use { st ->
                st.setObject(1, productId)
                st.executeQuery().use { it.next() }
            }
            if (!sample) continue
            val old = SeedProductImages.imageIds(conn, productId)
            conn.prepareStatement("DELETE FROM catalog.product_images WHERE product_id = ?").use { st ->
                st.setObject(1, productId)
                st.executeUpdate()
            }
            val new = SeedProductImages.insert(conn, productId, files)
            conn.prepareStatement("UPDATE orders.order_items SET image_url = replace(image_url, ?, ?) WHERE product_id = ? AND image_url LIKE ?").use { st ->
                old.forEachIndexed { i, oldId ->
                    st.setString(1, oldId.toString())
                    st.setString(2, new.getOrElse(i) { new.first() }.toString())
                    st.setObject(3, productId)
                    st.setString(4, "%$oldId%")
                    st.addBatch()
                }
                st.executeBatch()
            }
        }
    }

    private companion object {
        val BRANDS = mapOf(
            "01940000-0000-7000-8000-000000000001" to "Meher Studio",
            "01940000-0000-7000-8000-000000000002" to "Workday Edit",
            "01940000-0000-7000-8000-000000000003" to "Chhaap",
            "01940000-0000-7000-8000-000000000004" to "Velour Lane",
        )
    }
}
