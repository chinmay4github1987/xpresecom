package com.xpresecom.mobile

import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.request.HttpRequestBuilder
import io.ktor.client.request.bearerAuth
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.parameter
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.http.isSuccess
import io.ktor.serialization.kotlinx.json.json
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

// The XpresEcom API as the apps use it (contracts/openapi; same gateway as the web storefront).

@Serializable data class Colour(val name: String, val hex: String)
@Serializable data class Rating(val average: Double, val count: Int)
@Serializable data class ProductImage(val id: String, val url: String)

@Serializable
data class Product(
    val id: String,
    val brand: String,
    val name: String,
    val description: String? = null,
    val department: String,
    val category: String,
    val price: Int,
    val mrp: Int,
    val colours: List<Colour> = emptyList(),
    val sizes: List<String> = emptyList(),
    val tryOnReady: Boolean = false,
    val rating: Rating? = null,
    val images: List<ProductImage> = emptyList(),
) {
    val discountPercent: Int get() = if (mrp > price) ((mrp - price) * 100) / mrp else 0

    /** Vendors add one photo per colour, in colour order; fall back to the first photo. */
    fun imageFor(colour: String?): ProductImage? {
        val i = colours.indexOfFirst { it.name == colour }
        return images.getOrNull(if (i >= 0) i else 0) ?: images.firstOrNull()
    }
}

@Serializable data class Tokens(val accessToken: String, val refreshToken: String, val expiresIn: Long)
@Serializable data class LoginRequest(val email: String, val password: String)
@Serializable data class RegisterRequest(val email: String, val password: String, val fullName: String)
@Serializable data class RefreshRequest(val refreshToken: String)
@Serializable data class AddToBag(val productId: String, val colour: String, val size: String, val quantity: Int = 1)

@Serializable
data class BagLine(val id: String, val productId: String, val product: Product? = null, val colour: String, val size: String, val quantity: Int)

@Serializable
data class Bag(val lines: List<BagLine> = emptyList(), val itemCount: Int = 0, val subtotal: Int = 0, val mrpTotal: Int = 0, val deliveryFee: Int = 0, val total: Int = 0)

/** A problem+json error from the API, or a network failure, as a message fit to show. */
class ApiException(message: String, val status: Int? = null) : Exception(message)

@Serializable private data class Problem(val title: String? = null, val detail: String? = null)

/**
 * The API client. Tokens are kept in memory only (signing in again after the app restarts); an expired access
 * token is refreshed once with the refresh token before giving up.
 */
class XpresApi(val baseUrl: String, engine: HttpClient? = null) {
    private val json = Json { ignoreUnknownKeys = true; explicitNulls = false }
    private val http = engine ?: HttpClient()
    private val client = http.config { install(ContentNegotiation) { json(this@XpresApi.json) } }
    private var tokens: Tokens? = null

    val signedIn: Boolean get() = tokens != null

    /** Absolute URL of an image path the API returns (e.g. /api/v1/products/…/images/…). */
    fun assetUrl(path: String): String {
        if (path.startsWith("http")) return path
        val origin = baseUrl.substringBefore("/api/")
        return origin + path
    }

    suspend fun products(department: String? = null, query: String? = null): List<Product> = call {
        client.get("$baseUrl/products") {
            department?.let { parameter("department", it) }
            query?.takeIf { it.isNotBlank() }?.let { parameter("q", it) }
        }
    }

    suspend fun product(id: String): Product = call { client.get("$baseUrl/products/$id") }

    suspend fun signIn(email: String, password: String) {
        tokens = call<Tokens> { client.post("$baseUrl/auth/login") { jsonBody(LoginRequest(email.trim(), password)) } }
    }

    suspend fun register(name: String, email: String, password: String) {
        tokens = call<Tokens> { client.post("$baseUrl/auth/register") { jsonBody(RegisterRequest(email.trim(), password, name.trim())) } }
    }

    fun signOut() {
        tokens = null
    }

    suspend fun bag(): Bag = authed { client.get("$baseUrl/cart") { it() } }

    suspend fun addToBag(item: AddToBag): Bag = authed { client.post("$baseUrl/cart/items") { it(); jsonBody(item) } }

    suspend fun removeFromBag(lineId: String): Bag = authed { client.delete("$baseUrl/cart/items/$lineId") { it() } }

    private inline fun <reified T> HttpRequestBuilder.jsonBody(body: T) {
        contentType(ContentType.Application.Json)
        setBody(body)
    }

    /** Runs a signed-in request; on 401 refreshes the tokens once and retries. */
    private suspend inline fun <reified T> authed(crossinline request: suspend (auth: HttpRequestBuilder.() -> Unit) -> HttpResponse): T {
        val current = tokens ?: throw ApiException("Sign in to use your bag.", 401)
        val first = request { bearerAuth(current.accessToken) }
        if (first.status != HttpStatusCode.Unauthorized) return read(first)
        val refreshed = runCatching {
            call<Tokens> { client.post("$baseUrl/auth/refresh") { jsonBody(RefreshRequest(current.refreshToken)) } }
        }.getOrNull()
        if (refreshed == null) {
            tokens = null
            throw ApiException("Your session has ended. Sign in again.", 401)
        }
        tokens = refreshed
        return read(request { bearerAuth(refreshed.accessToken) })
    }

    private suspend inline fun <reified T> call(request: () -> HttpResponse): T {
        val response = try {
            request()
        } catch (e: ApiException) {
            throw e
        } catch (e: Exception) {
            throw ApiException("Can't reach XpresEcom. Check your connection and try again.")
        }
        return read(response)
    }

    private suspend inline fun <reified T> read(response: HttpResponse): T {
        if (response.status.isSuccess()) return response.body()
        val problem = runCatching { json.decodeFromString<Problem>(response.body<String>()) }.getOrNull()
        throw ApiException(problem?.detail ?: problem?.title ?: "Something went wrong (${response.status.value}).", response.status.value)
    }
}

/** ₹2,399 style prices (Indian digit grouping). */
fun formatInr(amount: Int): String {
    val s = amount.toString()
    if (s.length <= 3) return "₹$s"
    val last3 = s.takeLast(3)
    val rest = s.dropLast(3).reversed().chunked(2).joinToString(",").reversed()
    return "₹$rest,$last3"
}
