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

        val response = try {
            client.beta().messages().create(params)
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
            // No credentials at all, or the network call failed.
            log.error("Claude API call failed", e)
            throw AssistantUnavailableException("Xpres can't be reached right now. Try again in a moment.")
        }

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
