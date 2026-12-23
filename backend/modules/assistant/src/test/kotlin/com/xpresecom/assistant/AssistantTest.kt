package com.xpresecom.assistant

import com.xpresecom.assistant.application.AssistantReply
import com.xpresecom.assistant.application.AssistantService
import com.xpresecom.assistant.application.ChatTurn
import com.xpresecom.assistant.application.Speaker
import com.xpresecom.assistant.web.AssistantController
import com.xpresecom.assistant.web.ChatMessage
import com.xpresecom.assistant.web.ChatRequest
import com.xpresecom.assistant.application.AssistantService.Companion.checked
import com.xpresecom.assistant.application.Occasion
import com.xpresecom.assistant.application.OutfitBrief
import com.xpresecom.assistant.application.OutfitDraft
import com.xpresecom.assistant.application.OutfitsReply
import com.xpresecom.assistant.application.PieceDraft
import com.xpresecom.assistant.application.Slot
import com.xpresecom.assistant.web.OutfitRequest
import com.xpresecom.assistant.web.StyleCandidateBody
import com.xpresecom.assistant.web.StyleRequest
import com.xpresecom.assistant.application.StyleAdvice
import com.xpresecom.assistant.application.StyleCandidate
import com.xpresecom.assistant.application.StyleProfile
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
            ProductView(id, "Chhaap", "Block-print kurta set", "Hand block-printed\ncotton.", "Women", "Ethnic wear", 1899, 2999,
                listOf(ColourView("Indigo", "#33457A")), listOf("S", "M"), tryOnReady = true, rating = RatingView(4.5, 2210), images = emptyList()),
        ))
        assertTrue(prompt.contains("Catalog (1 products):"))
        assertTrue(prompt.contains("- id=$id | Chhaap Block-print kurta set | Women / Ethnic wear | ₹1899 (MRP ₹2999) | sizes S,M | colours Indigo | virtual try-on | rated 4.5 by 2210 | Hand block-printed cotton."))
    }

    @Test
    fun `style passes only the colour profile and scored candidates on`() {
        val profile = slot<StyleProfile>()
        val candidates = slot<List<StyleCandidate>>()
        every { service.style(capture(profile), capture(candidates)) } returns StyleAdvice("Warm earth tones suit you.", emptyList())
        val id = UUID.randomUUID().toString()
        controller.style(StyleRequest("warm", "medium", "high", listOf(StyleCandidateBody(" $id ", " Rust ", 91))))
        assertEquals(StyleProfile("warm", "medium", "high"), profile.captured)
        assertEquals(listOf(StyleCandidate(id, "Rust", 91)), candidates.captured)
    }

    @Test
    fun `style rejects unknown labels, missing candidates and scores out of range`() {
        val ex = assertThrows<FieldValidationException> { controller.style(StyleRequest("olive", "medium", "extreme", emptyList())) }
        assertEquals(setOf("undertone", "contrast", "candidates"), ex.fieldErrors.keys)
        assertThrows<FieldValidationException> {
            controller.style(StyleRequest("cool", "fair", "low", listOf(StyleCandidateBody(UUID.randomUUID().toString(), "Navy", 140))))
        }
    }

    @Test
    fun `outfit requests are validated and passed on as a brief`() {
        val brief = slot<OutfitBrief>()
        every { service.outfits(capture(brief)) } returns OutfitsReply(emptyList())
        controller.outfits(OutfitRequest("shopping", " 26°C, mall AC ", "", "Women", null))
        assertEquals(OutfitBrief(Occasion.SHOPPING, "26°C, mall AC", null, "Women", 2), brief.captured)

        val ex = assertThrows<FieldValidationException> { controller.outfits(OutfitRequest("wedding", null, null, "Pets", 5)) }
        assertEquals(setOf("occasion", "department", "count"), ex.fieldErrors.keys)
    }

    @Test
    fun `outfit pieces that are not real catalog products or colours are dropped or corrected`() {
        val shirt = ProductView(UUID.randomUUID(), "Northbound", "Oxford shirt", null, "Men", "Casual wear", 1899, 2499,
            listOf(ColourView("Sky", "#9CC3E6"), ColourView("White", "#F4F2EC")), listOf("M"), true, null, emptyList())
        val draft = OutfitDraft("Mall Day", listOf(
            PieceDraft("top", shirt.id.toString(), "white", "Sleeves rolled"),
            PieceDraft("FOOTWEAR", UUID.randomUUID().toString(), "Black", "Invented loafers"),
            PieceDraft("TOP", shirt.id.toString(), "Sky", "Duplicate"),
            PieceDraft("hat", shirt.id.toString(), "Sky", "Unknown slot"),
        ), listOf(" Bag: black crossbody ", ""), "Easy to change.")
        val outfit = draft.checked(mapOf(shirt.id.toString() to shirt))
        assertEquals(1, outfit.pieces.size)
        assertEquals(Slot.TOP, outfit.pieces[0].slot)
        assertEquals("White", outfit.pieces[0].colour)
        assertEquals(listOf("Bag: black crossbody"), outfit.missing)
    }
}
