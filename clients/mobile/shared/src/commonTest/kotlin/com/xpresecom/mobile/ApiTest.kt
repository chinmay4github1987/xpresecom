package com.xpresecom.mobile

import io.ktor.client.HttpClient
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

class ApiTest {
    private val jsonHeaders = headersOf(HttpHeaders.ContentType, "application/json")
    private val product = """{"id":"p1","brand":"Meher Studio","name":"Linen wrap midi dress","department":"Women","category":"Dresses",
        "price":2399,"mrp":3999,"colours":[{"name":"Sage","hex":"#A8B89E"},{"name":"Navy","hex":"#293359"}],"sizes":["S","M"],
        "images":[{"id":"i1","url":"/api/v1/products/p1/images/i1"},{"id":"i2","url":"/api/v1/products/p1/images/i2"}],"extra":"ignored"}"""

    @Test
    fun `reads products, ignoring fields it does not know, and passes filters`() = runTest {
        var url = ""
        val api = XpresApi("http://host:8080/api/v1", HttpClient(MockEngine { req ->
            url = req.url.toString()
            respond("[$product]", HttpStatusCode.OK, jsonHeaders)
        }))
        val list = api.products(department = "Women", query = "linen")
        assertEquals("Linen wrap midi dress", list.single().name)
        assertTrue(url.contains("department=Women") && url.contains("q=linen"), url)
        assertEquals(40, list.single().discountPercent)
        assertEquals("i2", list.single().imageFor("Navy")?.id)
        assertEquals("i1", list.single().imageFor("Unknown")?.id)
        assertEquals("http://host:8080/api/v1/products/p1/images/i1", api.assetUrl(list.single().images[0].url))
    }

    @Test
    fun `refreshes an expired session once, then retries`() = runTest {
        val seen = mutableListOf<String>()
        val api = XpresApi("http://h/api/v1", HttpClient(MockEngine { req ->
            val auth = req.headers[HttpHeaders.Authorization].orEmpty()
            seen += "${req.method.value} ${req.url.encodedPath} $auth"
            when (req.url.encodedPath) {
                "/api/v1/auth/login" -> respond("""{"accessToken":"old","refreshToken":"r1","expiresIn":900}""", HttpStatusCode.OK, jsonHeaders)
                "/api/v1/auth/refresh" -> respond("""{"accessToken":"new","refreshToken":"r2","expiresIn":900}""", HttpStatusCode.OK, jsonHeaders)
                else -> if (auth == "Bearer new") respond("""{"lines":[],"itemCount":0,"total":0}""", HttpStatusCode.OK, jsonHeaders)
                else respond("", HttpStatusCode.Unauthorized)
            }
        }))
        api.signIn("a@b.in", "pw")
        assertEquals(0, api.bag().itemCount)
        assertEquals(listOf("GET /api/v1/cart Bearer old", "POST /api/v1/auth/refresh ", "GET /api/v1/cart Bearer new"), seen.drop(1))
    }

    @Test
    fun `turns problem details into readable errors`() = runTest {
        val api = XpresApi("http://h/api/v1", HttpClient(MockEngine {
            respond("""{"title":"Unauthorized","detail":"Email or password is incorrect."}""", HttpStatusCode.Unauthorized, jsonHeaders)
        }))
        val e = assertFailsWith<ApiException> { api.signIn("a@b.in", "bad") }
        assertEquals("Email or password is incorrect.", e.message)
        assertFailsWith<ApiException> { api.bag() }
    }

    @Test
    fun `formats rupees with Indian grouping`() {
        assertEquals("₹999", formatInr(999))
        assertEquals("₹2,399", formatInr(2399))
        assertEquals("₹1,25,000", formatInr(125000))
    }
}
