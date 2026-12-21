package com.xpresecom.assistant

import com.xpresecom.assistant.application.AssistantReply
import com.xpresecom.assistant.application.AssistantService
import com.xpresecom.assistant.application.ChatTurn
import com.xpresecom.assistant.application.Speaker
import com.xpresecom.assistant.web.AssistantController
import com.xpresecom.assistant.web.ChatMessage
import com.xpresecom.assistant.web.ChatRequest
import com.xpresecom.catalog.api.ColourView
import com.xpresecom.catalog.api.ProductView
import com.xpresecom.catalog.api.RatingView
import com.xpresecom.platform.FieldValidationException
import io.mockk.every
import io.mockk.mockk
import io.mockk.slot
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.util.UUID

class AssistantTest {
    private val service = mockk<AssistantService>()
    private val controller = AssistantController(service)
    private val turns = slot<List<ChatTurn>>()

    init {
        every { service.chat(capture(turns)) } returns AssistantReply("ok", emptyList())
    }

    private fun chat(vararg messages: Pair<String?, String?>) =
        controller.chat(ChatRequest(messages.map { ChatMessage(it.first, it.second) }))

    @Test
    fun `passes an alternating conversation through, trimmed`() {
        chat("user" to " midi dresses? ", "assistant" to "Try these.", "user" to "under 2500")
        assertEquals(
            listOf(ChatTurn(Speaker.USER, "midi dresses?"), ChatTurn(Speaker.ASSISTANT, "Try these."), ChatTurn(Speaker.USER, "under 2500")),
            turns.captured,
        )
    }

    @Test
    fun `rejects empty, out-of-order, oversized and over-long conversations`() {
        assertThrows<FieldValidationException> { chat() }
        assertThrows<FieldValidationException> { chat("assistant" to "hi") }
        assertThrows<FieldValidationException> { chat("user" to "hi", "assistant" to "hello") }
        assertThrows<FieldValidationException> { chat("user" to "   ") }
        assertThrows<FieldValidationException> { chat("user" to "x".repeat(1001)) }
        val tooMany = (0 until 23).map { (if (it % 2 == 0) "user" else "assistant") to "m$it" }.toTypedArray()
        assertThrows<FieldValidationException> { chat(*tooMany) }
    }

    @Test
    fun `system prompt lists each product with its id and facts`() {
        val id = UUID.randomUUID()
        val prompt = AssistantService.systemPrompt(listOf(
            ProductView(id, "Libas", "Block-print kurta set", "Hand block-printed\ncotton.", "Women", "Ethnic wear", 1899, 2999,
                listOf(ColourView("Indigo", "#33457A")), listOf("S", "M"), tryOnReady = true, rating = RatingView(4.5, 2210), images = emptyList()),
        ))
        assertTrue(prompt.contains("Catalog (1 products):"))
        assertTrue(prompt.contains("- id=$id | Libas Block-print kurta set | Women / Ethnic wear | ₹1899 (MRP ₹2999) | sizes S,M | colours Indigo | virtual try-on | rated 4.5 by 2210 | Hand block-printed cotton."))
    }
}
