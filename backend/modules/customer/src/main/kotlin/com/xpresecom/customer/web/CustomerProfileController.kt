package com.xpresecom.customer.web

import com.xpresecom.customer.application.CustomerProfileService
import com.xpresecom.customer.application.ProfileUpdate
import com.xpresecom.customer.domain.ClothingSize
import com.xpresecom.customer.domain.CustomerProfile
import jakarta.validation.Valid
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.util.UUID

data class CustomerProfileRequest(
    // A string rather than the enum, so a bad value is a 422 field error instead of an unreadable body.
    @field:Pattern(regexp = "^(XS|S|M|L|XL|XXL)$", message = "Choose XS, S, M, L, XL or XXL.") val preferredSize: String? = null,
    @field:Size(max = 80, message = "City is too long.") val city: String? = null,
)

data class CustomerProfileResponse(val preferredSize: String?, val city: String?, val updatedAt: Instant?)

/** The signed-in customer's own shopping preferences. */
@RestController
@RequestMapping("/api/v1/customers/me/profile")
class CustomerProfileController(private val service: CustomerProfileService) {

    @GetMapping
    fun get(@AuthenticationPrincipal jwt: Jwt): CustomerProfileResponse = service.get(userId(jwt)).toResponse()

    @PutMapping
    fun update(@AuthenticationPrincipal jwt: Jwt, @Valid @RequestBody req: CustomerProfileRequest): CustomerProfileResponse =
        service.update(userId(jwt), ProfileUpdate(req.preferredSize?.let(ClothingSize::valueOf), req.city)).toResponse()

    private fun userId(jwt: Jwt) = UUID.fromString(jwt.subject)

    // updatedAt is null for a profile that has never been saved.
    private fun CustomerProfile.toResponse() = CustomerProfileResponse(preferredSize?.name, city, if (version == null) null else updatedAt)
}
