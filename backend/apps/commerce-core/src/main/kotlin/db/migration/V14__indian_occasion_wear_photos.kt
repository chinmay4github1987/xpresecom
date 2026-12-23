package db.migration

import org.flywaydb.core.api.migration.BaseJavaMigration
import org.flywaydb.core.api.migration.Context
import java.util.UUID

/** Attaches the bundled photos to the products added in V13. */
@Suppress("ClassName")
class V14__indian_occasion_wear_photos : BaseJavaMigration() {

    override fun migrate(context: Context) {
        for (n in 17..21) {
            val id = UUID.fromString("01940000-0000-7000-8000-0000000000$n")
            SeedProductImages.insert(context.connection, id, listOf("01.webp"))
        }
    }
}
