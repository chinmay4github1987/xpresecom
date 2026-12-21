package com.xpresecom.core

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.testcontainers.service.connection.ServiceConnection
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatusCode
import org.springframework.http.MediaType
import org.springframework.web.client.RestClient
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers
import org.testcontainers.kafka.KafkaContainer
import org.testcontainers.postgresql.PostgreSQLContainer

/** End-to-end auth flow against real Postgres (Flyway) and Kafka (outbox relay). Needs Docker. */
@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AuthFlowIT {

    companion object {
        @Container @ServiceConnection @JvmStatic
        val postgres = PostgreSQLContainer("postgres:16-alpine")

        @Container @ServiceConnection @JvmStatic
        val kafka = KafkaContainer("apache/kafka:3.8.0")
    }

    @Value("\${local.server.port}")
    private var port: Int = 0

    private val client by lazy { RestClient.create("http://localhost:$port/api/v1") }

    private fun post(path: String, body: Map<String, Any?>): Pair<HttpStatusCode, Map<*, *>?> =
        client.post().uri(path).contentType(MediaType.APPLICATION_JSON).body(body)
            .exchange { _, res -> res.statusCode to runCatching { res.bodyTo(Map::class.java) }.getOrNull() }

    @Test
    fun `register, login, rotate, and detect refresh-token reuse`() {
        val (regStatus, reg) = post("/auth/register", mapOf("email" to "Asha@Example.in", "password" to "correct-horse-battery", "fullName" to "Asha"))
        assertEquals(201, regStatus.value())

        val (dupStatus, _) = post("/auth/register", mapOf("email" to "asha@example.in", "password" to "correct-horse-battery", "fullName" to "Asha"))
        assertEquals(409, dupStatus.value())

        val (badLogin, _) = post("/auth/login", mapOf("email" to "asha@example.in", "password" to "wrong-password"))
        assertEquals(401, badLogin.value())

        val (loginStatus, login) = post("/auth/login", mapOf("email" to "asha@example.in", "password" to "correct-horse-battery"))
        assertEquals(200, loginStatus.value())
        val first = login!!["refreshToken"] as String

        val (rotStatus, rotated) = post("/auth/refresh", mapOf("refreshToken" to first))
        assertEquals(200, rotStatus.value())
        val second = rotated!!["refreshToken"] as String
        assertNotEquals(first, second)

        // Reusing the old token revokes the family, so the newest token stops working too.
        assertEquals(401, post("/auth/refresh", mapOf("refreshToken" to first)).first.value())
        assertEquals(401, post("/auth/refresh", mapOf("refreshToken" to second)).first.value())

        // Registration tokens are a separate family and still work.
        assertEquals(200, post("/auth/refresh", mapOf("refreshToken" to reg!!["refreshToken"])).first.value())
    }

    @Test
    fun `a new customer saves and reads back their size and city`() {
        val (_, reg) = post("/auth/register", mapOf("email" to "ravi@example.in", "password" to "correct-horse-battery", "fullName" to "Ravi"))
        val bearer = "Bearer ${reg!!["accessToken"]}"
        fun profile(method: HttpMethod, body: Map<String, Any?>? = null): Pair<HttpStatusCode, Map<*, *>?> =
            client.method(method).uri("/customers/me/profile").header("Authorization", bearer)
                .apply { if (body != null) contentType(MediaType.APPLICATION_JSON).body(body) }
                .exchange { _, res -> res.statusCode to runCatching { res.bodyTo(Map::class.java) }.getOrNull() }

        val (emptyStatus, empty) = profile(HttpMethod.GET)
        assertEquals(200, emptyStatus.value())
        assertEquals(null, empty!!["preferredSize"])

        val (badStatus, bad) = profile(HttpMethod.PUT, mapOf("preferredSize" to "XXXL", "city" to "Pune"))
        assertEquals(422, badStatus.value())
        assertEquals(setOf("preferredSize"), (bad!!["errors"] as Map<*, *>).keys)

        assertEquals(200, profile(HttpMethod.PUT, mapOf("preferredSize" to "M", "city" to " Bengaluru ")).first.value())
        val (_, saved) = profile(HttpMethod.GET)
        assertEquals("M", saved!!["preferredSize"])
        assertEquals("Bengaluru", saved["city"])
    }

    @Test
    fun `protected endpoints need a bearer token`() {
        val status = client.get().uri("/me").exchange { _, res -> res.statusCode }
        assertEquals(401, status.value())
    }
}
