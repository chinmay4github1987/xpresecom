package com.xpresecom.identity.web

import com.xpresecom.identity.application.AuthService
import com.xpresecom.identity.application.OtpSent
import com.xpresecom.identity.application.PhoneVerificationService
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
    val phoneVerified: Boolean,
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
        return UserProfile(user.id, user.email, user.fullName, user.phone, user.phoneVerifiedAt != null,
            user.roles.map { it.name }.sorted(), user.status.name, user.createdAt)
    }
}

data class PhoneRequest(@field:NotBlank(message = "Enter your mobile number.") @field:Size(max = 20, message = "Enter a valid mobile number.") val phone: String)

data class PhoneVerifyRequest(
    @field:NotBlank(message = "Enter your mobile number.") @field:Size(max = 20, message = "Enter a valid mobile number.") val phone: String,
    @field:Pattern(regexp = "^\\s*[0-9]{6}\\s*$", message = "Enter the 6-digit code.") val code: String,
)

data class PhoneVerified(val phone: String, val phoneVerified: Boolean)

/** Verify the signed-in user's mobile number with a one-time code (needed before checkout). */
@RestController
@RequestMapping("/api/v1/me/phone")
class PhoneController(private val phones: PhoneVerificationService) {

    @PostMapping("/otp")
    fun requestCode(@AuthenticationPrincipal jwt: Jwt, @Valid @RequestBody req: PhoneRequest): OtpSent =
        phones.requestCode(UUID.fromString(jwt.subject), req.phone)

    @PostMapping("/verify")
    fun verify(@AuthenticationPrincipal jwt: Jwt, @Valid @RequestBody req: PhoneVerifyRequest): PhoneVerified =
        phones.verify(UUID.fromString(jwt.subject), req.phone, req.code).let { PhoneVerified(it.phone!!, it.phoneVerified) }
}
