package com.xpresecom.cart.web

import com.xpresecom.cart.application.CartService
import com.xpresecom.cart.application.CartView
import jakarta.validation.Valid
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

data class AddToCartRequest(
    @field:NotNull(message = "Choose a product.") val productId: UUID?,
    @field:NotBlank(message = "Choose a colour.") @field:Size(max = 30) val colour: String?,
    @field:NotBlank(message = "Choose a size.") @field:Size(max = 4) val size: String?,
    @field:Min(1, message = "Choose 1 to 10.") @field:Max(10, message = "Choose 1 to 10.") val quantity: Int = 1,
)

data class QuantityRequest(@field:Min(1, message = "Choose 1 to 10.") @field:Max(10, message = "Choose 1 to 10.") val quantity: Int)

/** The signed-in customer's bag. Every response is the whole bag, priced from the live catalog. */
@RestController
@RequestMapping("/api/v1/cart")
class CartController(private val cart: CartService) {

    @GetMapping
    fun get(@AuthenticationPrincipal jwt: Jwt): CartView = cart.view(user(jwt))

    @PostMapping("/items")
    fun add(@AuthenticationPrincipal jwt: Jwt, @Valid @RequestBody req: AddToCartRequest): CartView =
        cart.add(user(jwt), req.productId!!, req.colour!!, req.size!!, req.quantity)

    @PatchMapping("/items/{id}")
    fun setQuantity(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @Valid @RequestBody req: QuantityRequest): CartView =
        cart.setQuantity(user(jwt), id, req.quantity)

    @DeleteMapping("/items/{id}")
    fun remove(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID): CartView = cart.remove(user(jwt), id)

    private fun user(jwt: Jwt) = UUID.fromString(jwt.subject)
}
