package com.xpresecom.order.application

import com.xpresecom.platform.DomainException
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.stereotype.Component
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.security.MessageDigest
import java.util.Base64
import java.util.HexFormat
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

class PaymentUnavailableException : DomainException(
    HttpStatus.BAD_GATEWAY, "Payment unavailable", "Online payment can't be started right now. Try again, or choose cash on delivery.",
)

/** Online payments. Amounts are in whole rupees here; the gateway works in paise. */
interface PaymentGateway {
    val enabled: Boolean
    /** Public key the browser checkout needs; safe to send to clients. */
    val keyId: String

    /** Creates a gateway order for [amountRupees] and returns its id. */
    fun createOrder(receipt: String, amountRupees: Int): String

    /** True only if the gateway signed this payment for this gateway order. */
    fun verifySignature(gatewayOrderId: String, paymentId: String, signature: String): Boolean
}

/**
 * Razorpay Orders API (use test-mode keys: rzp_test_...). The client-side checkout returns
 * order id, payment id and signature; the signature is HMAC-SHA256("order_id|payment_id", key secret).
 */
@Component
class RazorpayGateway(
    @Value("\${xpresecom.payments.razorpay.key-id:}") override val keyId: String,
    @Value("\${xpresecom.payments.razorpay.key-secret:}") private val keySecret: String,
    @Value("\${xpresecom.payments.razorpay.base-url:https://api.razorpay.com}") baseUrl: String,
) : PaymentGateway {
    private val log = LoggerFactory.getLogger(javaClass)
    override val enabled = keyId.isNotBlank() && keySecret.isNotBlank()

    private val http = RestClient.builder()
        .baseUrl(baseUrl)
        .defaultHeader("Authorization", "Basic " + Base64.getEncoder().encodeToString("$keyId:$keySecret".toByteArray()))
        .build()

    init {
        if (!enabled) log.info("Razorpay keys not set (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET): online payment is off, cash on delivery only.")
        else if (!keyId.startsWith("rzp_test_")) log.warn("Razorpay is using a LIVE key: real money will move.")
    }

    override fun createOrder(receipt: String, amountRupees: Int): String {
        if (!enabled) throw PaymentUnavailableException()
        try {
            val body = http.post().uri("/v1/orders").contentType(MediaType.APPLICATION_JSON)
                .body(mapOf("amount" to amountRupees * 100, "currency" to "INR", "receipt" to receipt))
                .retrieve().body(Map::class.java)
            return body?.get("id") as? String ?: throw PaymentUnavailableException()
        } catch (e: RestClientException) {
            log.warn("Razorpay order creation failed: {}", e.message)
            throw PaymentUnavailableException()
        }
    }

    override fun verifySignature(gatewayOrderId: String, paymentId: String, signature: String): Boolean =
        enabled && signatureMatches(keySecret, gatewayOrderId, paymentId, signature)

    companion object {
        fun sign(secret: String, gatewayOrderId: String, paymentId: String): String {
            val mac = Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(secret.toByteArray(), "HmacSHA256")) }
            return HexFormat.of().formatHex(mac.doFinal("$gatewayOrderId|$paymentId".toByteArray()))
        }

        fun signatureMatches(secret: String, gatewayOrderId: String, paymentId: String, signature: String): Boolean =
            MessageDigest.isEqual(sign(secret, gatewayOrderId, paymentId).toByteArray(), signature.lowercase().toByteArray())
    }
}
