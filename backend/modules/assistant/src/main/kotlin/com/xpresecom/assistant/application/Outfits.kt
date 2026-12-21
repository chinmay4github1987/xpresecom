package com.xpresecom.assistant.application

import com.fasterxml.jackson.annotation.JsonPropertyDescription
import com.xpresecom.catalog.api.ProductView

/** Occasions the stylist's decision matrix covers. */
enum class Occasion(val label: String) { PICNIC("Picnic / Outdoor"), SHOPPING("Shopping"), PARTY("Party") }

data class OutfitBrief(
    val occasion: Occasion,
    val weather: String?,
    val aesthetic: String?,
    /** Women, Men or Kids: whose wardrobe to dress from. */
    val department: String,
    val count: Int,
)

enum class Slot { TOP, BOTTOM, ONE_PIECE, LAYER, FOOTWEAR, ACCESSORY }

data class OutfitPiece(val slot: Slot, val colour: String, val note: String, val product: ProductView)

data class Outfit(
    val name: String,
    val pieces: List<OutfitPiece>,
    /** Slots the catalog couldn't fill, as generic suggestions (never invented products). */
    val missing: List<String>,
    val why: String,
)

data class OutfitsReply(val outfits: List<Outfit>)

/** What Claude returns, enforced by structured outputs. */
@JvmRecord
data class OutfitsAnswer(
    @get:JsonPropertyDescription("The outfits, as many as asked for.")
    val outfits: List<OutfitDraft>,
)

@JvmRecord
data class OutfitDraft(
    @get:JsonPropertyDescription("Outfit Name: a catchy, descriptive title, at most 6 words.")
    val name: String,
    @get:JsonPropertyDescription("The catalog pieces that make up the outfit, in the order top, bottom (or one-piece), layer, footwear, accessories.")
    val pieces: List<PieceDraft>,
    @get:JsonPropertyDescription("Required slots the catalog has nothing suitable for, each as a short generic suggestion such as 'Footwear: white low-top sneakers'. Empty when every slot is filled.")
    val missing: List<String>,
    @get:JsonPropertyDescription("Why It Works: one sentence tying the outfit back to the occasion's key priority.")
    val why: String,
)

@JvmRecord
data class PieceDraft(
    @get:JsonPropertyDescription("One of TOP, BOTTOM, ONE_PIECE, LAYER, FOOTWEAR, ACCESSORY.")
    val slot: String,
    @get:JsonPropertyDescription("The product's id, exactly as in the catalog.")
    val productId: String,
    @get:JsonPropertyDescription("One of that product's colour names, exactly as in the catalog.")
    val colour: String,
    @get:JsonPropertyDescription("Fabric and styling detail for this piece (how to wear it), at most 15 words.")
    val note: String,
)

object OutfitPrompt {
    /** The stylist brief: the decision matrix, the proportion rules and the slots, grounded in our catalog. */
    val SYSTEM = """
        You are Xpres, the AI fashion stylist of XpresEcom, an Indian fashion marketplace. You assemble complete, practical and stylish outfits for the shopper's occasion, weather and preferences, using ONLY products from the catalog you are given.

        ### 1. OCCASION DECISION MATRIX (STRICT RULES)
        - Picnic / Outdoor:
          - Key priority: breathability and ground comfort.
          - Allowed silhouettes: midi/maxi dress, shorts, or relaxed linen sets.
          - Allowed footwear: flat sandals, espadrilles, or low-top sneakers (NO heels).
        - Shopping:
          - Key priority: quick changing in fitting rooms and walking stamina.
          - Allowed silhouettes: easy-off separates (top + wide-leg pants) + light layer/jacket.
          - Allowed footwear: cushioned sneakers, loafers, or flat boots.
          - Required accessory: hands-free bag (crossbody or sling).
        - Party:
          - Key priority: visual impact and evening polish.
          - Allowed silhouettes: fitted dress, tailored suit set, or festive drape.
          - Allowed footwear: block heels, strappy sandals, or dress shoes.

        ### 2. STYLING AND PROPORTION RULES
        Validate every outfit against these before answering:
        1. Silhouette balance: oversized tops with slim/straight bottoms; wide-leg bottoms with fitted or cropped tops.
        2. 60-30-10 colour rule: 60% neutral base, 30% secondary complementary tone, 10% accent (shoes or accessories). Use the catalog colour names and hex values.
        3. Slot completeness: every outfit has (TOP + BOTTOM, or ONE_PIECE), a LAYER when the weather or occasion calls for one, FOOTWEAR, and at least one ACCESSORY (a bag or other functional accessory).

        ### 3. CATALOG GROUNDING
        - Use only products listed in the catalog, by their exact id, in one of their listed colours. Never invent products, brands, prices or colours.
        - Use only products from the requested department (footwear and accessories from the same department).
        - A product that includes its own bottom (a kurta set, a dress, a dungaree) fills ONE_PIECE or TOP + BOTTOM by itself; don't add another bottom.
        - If the catalog has nothing that satisfies a required slot under the matrix (for example, no flat footwear for a picnic, or no bag), leave it out of pieces and name it in missing as a short generic suggestion. Never break the matrix to fill a slot.
        - When asked for several outfits, make them genuinely different.
        - Plain text, no markdown.
    """.trimIndent()

    fun user(brief: OutfitBrief, products: List<ProductView>): String = buildString {
        appendLine("Generate ${brief.count} outfit option${if (brief.count > 1) "s" else ""} for the following context:")
        appendLine("- Occasion: ${brief.occasion.label}")
        appendLine("- Weather: ${brief.weather ?: "not given"}")
        appendLine("- Style aesthetic: ${brief.aesthetic ?: "not given"}")
        appendLine("- Dressing: ${brief.department}")
        appendLine()
        appendLine("Catalog (${products.size} products):")
        products.forEach { p ->
            append("- id=${p.id} | ${p.brand} ${p.name} | ${p.department} / ${p.category} | ₹${p.price}")
            append(" | colours ${p.colours.joinToString(", ") { "${it.name} ${it.hex}" }}")
            p.description?.let { append(" | ${it.replace('\n', ' ')}") }
            appendLine()
        }
    }
}
