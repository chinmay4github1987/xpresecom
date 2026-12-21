package com.xpresecom.identity.web

import com.xpresecom.identity.application.AuthService
import com.xpresecom.identity.application.Registration
import com.xpresecom.identity.application.TokenPair
import com.xpresecom.identity.domain.Role
import jakarta.validation.Valid
import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import org.springframework.http.HttpStatus
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.util.UUID

data class RegisterRequest(
    @field:Email(message = "Enter a valid email address.") @field:NotBlank(message = "Enter your email.")
    @field:Size(max = 254, message = "Email is too long.") val email: String,
    @field:Pattern(regexp = "^\\+?[0-9]{10,15}$", message = "Enter 10 to 15 digits, optionally starting with +.") val phone: String? = null,
    @field:Size(min = 10, max = 128, message = "Use 10 to 128 characters.") val password: String,
    @field:NotBlank(message = "Enter your name.") @field:Size(max = 120, message = "Name is too long.") val fullName: String,
    /** CUSTOMER (default) or VENDOR. Vendors can list products; there is no approval step yet. */
    @field:Pattern(regexp = "^(CUSTOMER|VENDOR)$", message = "Choose CUSTOMER or VENDOR.") val accountType: String? = null,
)

data class LoginRequest(
    @field:Email(message = "Enter a valid email address.") @field:NotBlank(message = "Enter your email.") val email: String,
    @field:NotBlank(message = "Enter your password.") val password: String,
)

data class UserProfile(
    val id: UUID,
    val email: String,
    val fullName: String,
    val phone: String?,
    val roles: List<String>,
    val status: String,
    val createdAt: Instant,
)

data class RefreshRequest(@field:NotBlank val refreshToken: String)

/** Implements contracts/openapi/auth.yaml. */
@RestController
@RequestMapping("/api/v1/auth")
class AuthController(private val auth: AuthService) {

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    fun register(@Valid @RequestBody req: RegisterRequest): TokenPair =
        auth.register(Registration(req.email, req.phone, req.password, req.fullName,
            if (req.accountType == "VENDOR") Role.VENDOR_STAFF else Role.CUSTOMER))

    @PostMapping("/login")
    fun login(@Valid @RequestBody req: LoginRequest): TokenPair = auth.login(req.email, req.password)

    @PostMapping("/refresh")
    fun refresh(@Valid @RequestBody req: RefreshRequest): TokenPair = auth.refresh(req.refreshToken)

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun logout(@Valid @RequestBody req: RefreshRequest) = auth.logout(req.refreshToken)
}

/** The signed-in user's own profile. The access token's subject is the user id. */
@RestController
@RequestMapping("/api/v1/me")
class MeController(private val auth: AuthService) {

    @GetMapping
    fun me(@AuthenticationPrincipal jwt: Jwt): UserProfile {
        val user = auth.profile(UUID.fromString(jwt.subject))
        return UserProfile(user.id, user.email, user.fullName, user.phone, user.roles.map { it.name }.sorted(),
            user.status.name, user.createdAt)
    }
}
