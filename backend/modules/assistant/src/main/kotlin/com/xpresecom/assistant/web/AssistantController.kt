package com.xpresecom.assistant.web

import com.xpresecom.assistant.application.AssistantReply
import com.xpresecom.assistant.application.AssistantService
import com.xpresecom.assistant.application.ChatTurn
import com.xpresecom.assistant.application.Occasion
import com.xpresecom.assistant.application.OutfitBrief
import com.xpresecom.assistant.application.OutfitsReply
import com.xpresecom.assistant.application.Speaker
import com.xpresecom.assistant.application.StyleAdvice
import com.xpresecom.assistant.application.StyleCandidate
import com.xpresecom.assistant.application.StyleProfile
import com.xpresecom.platform.FieldValidationException
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

data class ChatMessage(val role: String? = null, val content: String? = null)

data class ChatRequest(val messages: List<ChatMessage>? = null)

data class OutfitRequest(
    val occasion: String? = null,
    val weather: String? = null,
    val aesthetic: String? = null,
    val department: String? = null,
    val count: Int? = null,
)

data class StyleCandidateBody(val productId: String? = null, val colour: String? = null, val score: Int? = null)

data class StyleRequest(
    val undertone: String? = null,
    val depth: String? = null,
    val contrast: String? = null,
    val candidates: List<StyleCandidateBody>? = null,
)

/** Signed-in shoppers only (every API call costs money); the gateway also rate-limits this route. */
@RestController
@RequestMapping("/api/v1/assistant")
class AssistantController(private val assistant: AssistantService) {

    @PostMapping("/chat")
    fun chat(@RequestBody req: ChatRequest): AssistantReply = assistant.chat(validate(req.messages.orEmpty()))

    @PostMapping("/outfits")
    fun outfits(@RequestBody req: OutfitRequest): OutfitsReply {
        val errors = mutableMapOf<String, String>()
        val occasion = Occasion.entries.firstOrNull { it.name.equals(req.occasion?.trim(), ignoreCase = true) }
        if (occasion == null) errors["occasion"] = "Occasion must be one of ${Occasion.entries.joinToString { it.name.lowercase() }}."
        if (req.department !in OUTFIT_DEPARTMENTS) errors["department"] = "Department must be one of ${OUTFIT_DEPARTMENTS.joinToString()}."
        if ((req.weather?.length ?: 0) > 120) errors["weather"] = "Keep the weather under 120 characters."
        if ((req.aesthetic?.length ?: 0) > 120) errors["aesthetic"] = "Keep the style under 120 characters."
        if ((req.count ?: 2) !in 1..3) errors["count"] = "Ask for 1 to 3 outfits."
        if (errors.isNotEmpty()) throw FieldValidationException(errors)
        return assistant.outfits(
            OutfitBrief(occasion!!, req.weather?.trim()?.ifEmpty { null }, req.aesthetic?.trim()?.ifEmpty { null }, req.department!!, req.count ?: 2),
        )
    }

    @PostMapping("/style")
    fun style(@RequestBody req: StyleRequest): StyleAdvice {
        val errors = mutableMapOf<String, String>()
        if (req.undertone !in UNDERTONES) errors["undertone"] = "Undertone must be one of ${UNDERTONES.joinToString()}."
        if (req.depth !in DEPTHS) errors["depth"] = "Depth must be one of ${DEPTHS.joinToString()}."
        if (req.contrast !in CONTRASTS) errors["contrast"] = "Contrast must be one of ${CONTRASTS.joinToString()}."
        val candidates = req.candidates.orEmpty()
        when {
            candidates.isEmpty() -> errors["candidates"] = "Send at least one candidate."
            candidates.size > MAX_CANDIDATES -> errors["candidates"] = "Send at most $MAX_CANDIDATES candidates."
            candidates.any { it.productId.isNullOrBlank() || it.colour.isNullOrBlank() || it.colour.length > 30 || it.score !in 0..100 } ->
                errors["candidates"] = "Each candidate needs a productId, a colour and a score from 0 to 100."
        }
        if (errors.isNotEmpty()) throw FieldValidationException(errors)
        return assistant.style(
            StyleProfile(req.undertone!!, req.depth!!, req.contrast!!),
            candidates.map { StyleCandidate(it.productId!!.trim(), it.colour!!.trim(), it.score!!) },
        )
    }

    private fun validate(messages: List<ChatMessage>): List<ChatTurn> {
        fun invalid(message: String): Nothing = throw FieldValidationException(mapOf("messages" to message))
        if (messages.isEmpty()) invalid("Send at least one message.")
        if (messages.size > MAX_MESSAGES) invalid("Start a new chat: at most $MAX_MESSAGES messages are kept.")
        return messages.mapIndexed { i, m ->
            val expected = if (i % 2 == 0) "user" else "assistant"
            if (m.role != expected) invalid("Messages must alternate, starting and ending with the user.")
            val text = m.content?.trim().orEmpty()
            if (text.isEmpty()) invalid("Messages can't be empty.")
            if (text.length > MAX_CHARS) invalid("Keep each message under $MAX_CHARS characters.")
            ChatTurn(if (expected == "user") Speaker.USER else Speaker.ASSISTANT, text)
        }.also { if (it.last().speaker != Speaker.USER) invalid("Messages must alternate, starting and ending with the user.") }
    }

    companion object {
        const val MAX_MESSAGES = 21
        const val MAX_CHARS = 1000
        const val MAX_CANDIDATES = 12
        val OUTFIT_DEPARTMENTS = setOf("Women", "Men", "Kids")
        val UNDERTONES = setOf("warm", "cool", "neutral")
        val DEPTHS = setOf("fair", "light", "medium", "tan", "deep")
        val CONTRASTS = setOf("low", "medium", "high")
    }
}
