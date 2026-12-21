package com.xpresecom.assistant.application

import com.anthropic.client.AnthropicClient
import com.anthropic.client.okhttp.AnthropicOkHttpClient
import com.anthropic.errors.AnthropicServiceException
import com.anthropic.errors.PermissionDeniedException
import com.anthropic.errors.UnauthorizedException
import com.anthropic.models.beta.AnthropicBeta
import com.anthropic.models.beta.messages.BetaStopReason
import com.anthropic.models.beta.messages.MessageCreateParams
import com.fasterxml.jackson.annotation.JsonPropertyDescription
import com.xpresecom.catalog.api.CatalogApi
import com.xpresecom.catalog.api.ProductView
import com.xpresecom.platform.DomainException
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service

enum class Speaker { USER, ASSISTANT }

data class ChatTurn(val speaker: Speaker, val text: String)

data class AssistantReply(val reply: String, val products: List<ProductView>)

/** What Claude returns, enforced by structured outputs. */
@JvmRecord
data class AssistantAnswer(
    @get:JsonPropertyDescription("The reply to the shopper: friendly, 1-4 short sentences, plain text without markdown.")
    val reply: String,
    @get:JsonPropertyDescription("Ids of up to 4 catalog products to show with the reply, best match first. Empty when none fit.")
    val productIds: List<String>,
)

/** What the browser measured from the shopper's photo: no image, only these labels. */
data class StyleProfile(val undertone: String, val depth: String, val contrast: String)

/** A product colour with the match score the browser computed for this profile. */
data class StyleCandidate(val productId: String, val colour: String, val score: Int)

data class StyleNote(val productId: String, val colour: String, val note: String)

data class StyleAdvice(val headline: String, val notes: List<StyleNote>)

@JvmRecord
data class StyleAnswer(
    @get:JsonPropertyDescription("One friendly sentence summing up which colours suit this shopper and why, plain text.")
    val headline: String,
    @get:JsonPropertyDescription("One note per candidate, in the order given.")
    val notes: List<StyleAnswerNote>,
)

@JvmRecord
data class StyleAnswerNote(
    @get:JsonPropertyDescription("The candidate's productId, exactly as given.")
    val productId: String,
    @get:JsonPropertyDescription("The candidate's colour, exactly as given.")
    val colour: String,
    @get:JsonPropertyDescription("Why this colour works (or how to make it work) for this shopper, and one thing to pair it with. At most 22 words, plain text.")
    val note: String,
)

class AssistantUnavailableException(detail: String) : DomainException(HttpStatus.SERVICE_UNAVAILABLE, "Assistant unavailable", detail)

/**
 * "Ask Xpres": answers shopping questions from the live catalog. One Messages API call per turn;
 * the catalog is small enough to send whole, and the reply's product ids are checked against it.
 */
@Service
class AssistantService(
    private val catalog: CatalogApi,
    @Value("\${xpresecom.assistant.model:claude-opus-5-5}") private val model: String,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    // Created on first use, so the app starts (and everything else works) without Claude credentials.
    private val client: AnthropicClient by lazy { AnthropicOkHttpClient.fromEnv() }

    /**
     * Stylist notes for the shopper's best-matching looks. The scores are computed in the browser from the
     * shopper's colouring; Claude explains them. No photo is sent, only the profile labels.
     */
    fun style(profile: StyleProfile, candidates: List<StyleCandidate>): StyleAdvice {
        val byId = catalog.activeProducts().associateBy { it.id.toString() }
        val known = candidates.filter { c -> byId[c.productId]?.colours?.any { it.name == c.colour } == true }
        if (known.isEmpty()) return StyleAdvice("Pick a few pieces to see how they suit you.", emptyList())
        val user = buildString {
            appendLine("Shopper's colouring: ${profile.undertone} undertone, ${profile.depth} skin depth, ${profile.contrast} contrast between hair and skin.")
            appendLine("Candidates with their match score (0-100, computed from colour harmony):")
            known.forEach { c ->
                val p = byId.getValue(c.productId)
                val hex = p.colours.first { it.name == c.colour }.hex
                appendLine("- productId=${c.productId} | ${p.brand} ${p.name} (${p.category}) | colour ${c.colour} $hex | score ${c.score}")
            }
        }
        val params = MessageCreateParams.builder()
            .model(model)
            .maxTokens(4096L)
            .addBeta(AnthropicBeta.SERVER_SIDE_FALLBACK_2026_07_01)
            .fallbacksDefault()
            .system(STYLIST)
            .addUserMessage(user)
            .outputConfig(StyleAnswer::class.java)
            .build()
        val response = call { client.beta().messages().create(params) }
        if (response.stopReason().orElse(null) == BetaStopReason.REFUSAL) {
            return StyleAdvice("Here are your best colour matches.", emptyList())
        }
        val answer = response.content().firstNotNullOfOrNull { it.text().orElse(null)?.text() }
            ?: throw AssistantUnavailableException("The stylist didn't finish. Try again.")
        val allowed = known.map { it.productId to it.colour }.toSet()
        val notes = answer.notes
            .filter { (it.productId to it.colour) in allowed }
            .distinctBy { it.productId to it.colour }
            .map { StyleNote(it.productId, it.colour, it.note.trim()) }
        return StyleAdvice(answer.headline.trim(), notes)
    }

    /**
     * Whole outfits for an occasion, built by Claude from the live catalog under the stylist's decision matrix.
     * Every piece is checked against the catalog: unknown ids, colours or departments are dropped.
     */
    fun outfits(brief: OutfitBrief): OutfitsReply {
        val products = catalog.activeProducts().filter { it.department == brief.department }
        if (products.isEmpty()) return OutfitsReply(emptyList())
        val params = MessageCreateParams.builder()
            .model(model)
            .maxTokens(16000L)
            .addBeta(AnthropicBeta.SERVER_SIDE_FALLBACK_2026_07_01)
            .fallbacksDefault()
            .system(OutfitPrompt.SYSTEM)
            .addUserMessage(OutfitPrompt.user(brief, products))
            .outputConfig(OutfitsAnswer::class.java)
            .build()
        val response = call { client.beta().messages().create(params) }
        if (response.stopReason().orElse(null) == BetaStopReason.REFUSAL) return OutfitsReply(emptyList())
        val answer = response.content().firstNotNullOfOrNull { it.text().orElse(null)?.text() }
            ?: throw AssistantUnavailableException("The stylist didn't finish. Try again.")
        return OutfitsReply(answer.outfits.take(brief.count).map { it.checked(products.associateBy { p -> p.id.toString() }) })
    }

    private fun <T> call(block: () -> T): T = try {
        block()
    } catch (e: UnauthorizedException) {
        log.error("Claude API rejected the credentials", e)
        throw AssistantUnavailableException("The assistant isn't set up on this server yet.")
    } catch (e: PermissionDeniedException) {
        log.error("Claude API denied access", e)
        throw AssistantUnavailableException("The assistant isn't set up on this server yet.")
    } catch (e: AnthropicServiceException) {
        log.warn("Claude API error {}", e.statusCode(), e)
        throw AssistantUnavailableException("Xpres is busy right now. Try again in a moment.")
    } catch (e: RuntimeException) {
        log.error("Claude API call failed", e)
        throw AssistantUnavailableException("Xpres can't be reached right now. Try again in a moment.")
    }

    fun chat(conversation: List<ChatTurn>): AssistantReply {
        val products = catalog.activeProducts()
        val params = MessageCreateParams.builder()
            .model(model)
            .maxTokens(4096L)
            .addBeta(AnthropicBeta.SERVER_SIDE_FALLBACK_2026_07_01)
            .fallbacksDefault()
            .system(systemPrompt(products))
            .apply {
                conversation.forEach { turn ->
                    when (turn.speaker) {
                        Speaker.USER -> addUserMessage(turn.text)
                        Speaker.ASSISTANT -> addAssistantMessage(turn.text)
                    }
                }
            }
            .outputConfig(AssistantAnswer::class.java)
            .build()

        val response = call { client.beta().messages().create(params) }

        if (response.stopReason().orElse(null) == BetaStopReason.REFUSAL) {
            return AssistantReply("Sorry, I can't help with that. Ask me about clothes, sizes or styles in our catalog.", emptyList())
        }
        val answer = response.content().firstNotNullOfOrNull { block -> block.text().orElse(null)?.text() }
            ?: throw AssistantUnavailableException("Xpres didn't finish that answer. Try asking again.")

        val byId = products.associateBy { it.id.toString() }
        val picked = answer.productIds.mapNotNull { byId[it] }.distinctBy { it.id }.take(4)
        return AssistantReply(answer.reply.trim(), picked)
    }

    companion object {
        /** Keeps only pieces that are real catalog products in a real colour, one product once per outfit. */
        fun OutfitDraft.checked(byId: Map<String, ProductView>): Outfit {
            val pieces = pieces.mapNotNull { d ->
                val product = byId[d.productId.trim()] ?: return@mapNotNull null
                val slot = runCatching { Slot.valueOf(d.slot.trim().uppercase().replace('-', '_')) }.getOrNull() ?: return@mapNotNull null
                val colour = product.colours.firstOrNull { it.name.equals(d.colour.trim(), ignoreCase = true) }?.name
                    ?: product.colours.firstOrNull()?.name ?: return@mapNotNull null
                OutfitPiece(slot, colour, d.note.trim(), product)
            }.distinctBy { it.product.id }
            return Outfit(name.trim(), pieces, missing.map { it.trim() }.filter { it.isNotEmpty() }, why.trim())
        }

        const val STYLIST = "You are Xpres, the personal stylist of XpresEcom, an Indian fashion marketplace. " +
            "You get a shopper's colouring (undertone, skin depth, hair-skin contrast) and product colours with a match score. " +
            "Write warm, specific, confident notes grounded in colour theory: say why a colour flatters this colouring, or for a lower score how to wear it " +
            "(near the face or away from it, with what). Suggest pairings in general terms (for example 'white sneakers', 'a gold watch'). " +
            "Never comment on the shopper's looks, face, body, weight, age, gender or ethnicity; talk only about colours and clothes. " +
            "Never change or restate the scores. Plain text, no markdown."

        fun systemPrompt(products: List<ProductView>): String = buildString {
            appendLine("You are Xpres, the shopping assistant of XpresEcom, an Indian fashion marketplace. Prices are in rupees and include taxes.")
            appendLine("Help shoppers find clothes in the catalog below: suggest products, compare them, and answer questions about price, sizes, colours and categories.")
            appendLine("Recommend only products from this catalog, by their exact id. Never invent products, prices, stock, delivery times or offers.")
            appendLine("If nothing fits, say so briefly and suggest a different search. For questions unrelated to shopping here, politely steer back.")
            appendLine("Keep replies to 1-4 short sentences in plain text.")
            appendLine()
            appendLine("Catalog (${products.size} products):")
            products.forEach { p ->
                append("- id=${p.id} | ${p.brand} ${p.name} | ${p.department} / ${p.category} | ₹${p.price}")
                if (p.mrp > p.price) append(" (MRP ₹${p.mrp})")
                append(" | sizes ${p.sizes.joinToString(",")} | colours ${p.colours.joinToString(",") { it.name }}")
                if (p.tryOnReady) append(" | virtual try-on")
                p.rating?.let { append(" | rated ${it.average} by ${it.count}") }
                p.description?.let { append(" | ${it.replace('\n', ' ')}") }
                appendLine()
            }
        }
    }
}
