package com.xpresecom.assistant.web

import com.xpresecom.assistant.application.AssistantReply
import com.xpresecom.assistant.application.AssistantService
import com.xpresecom.assistant.application.ChatTurn
import com.xpresecom.assistant.application.Speaker
import com.xpresecom.platform.FieldValidationException
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

data class ChatMessage(val role: String? = null, val content: String? = null)

data class ChatRequest(val messages: List<ChatMessage>? = null)

/** Signed-in shoppers only (every API call costs money); the gateway also rate-limits this route. */
@RestController
@RequestMapping("/api/v1/assistant")
class AssistantController(private val assistant: AssistantService) {

    @PostMapping("/chat")
    fun chat(@RequestBody req: ChatRequest): AssistantReply = assistant.chat(validate(req.messages.orEmpty()))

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
    }
}
