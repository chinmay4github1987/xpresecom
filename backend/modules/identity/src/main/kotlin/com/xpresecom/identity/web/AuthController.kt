package com.xpresecom.identity.web

import com.xpresecom.identity.application.AuthService
import com.xpresecom.identity.application.Registration
import com.xpresecom.identity.application.TokenPair
import jakarta.validation.Valid
import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

data class RegisterRequest(
    @field:Email @field:NotBlank @field:Size(max = 254) val email: String,
    @field:Pattern(regexp = "^\\+?[0-9]{10,15}$") val phone: String? = null,
    @field:Size(min = 10, max = 128) val password: String,
    @field:NotBlank @field:Size(max = 120) val fullName: String,
)

data class LoginRequest(@field:Email @field:NotBlank val email: String, @field:NotBlank val password: String)

data class RefreshRequest(@field:NotBlank val refreshToken: String)

/** Implements contracts/openapi/auth.yaml. */
@RestController
@RequestMapping("/api/v1/auth")
class AuthController(private val auth: AuthService) {

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    fun register(@Valid @RequestBody req: RegisterRequest): TokenPair =
        auth.register(Registration(req.email, req.phone, req.password, req.fullName))

    @PostMapping("/login")
    fun login(@Valid @RequestBody req: LoginRequest): TokenPair = auth.login(req.email, req.password)

    @PostMapping("/refresh")
    fun refresh(@Valid @RequestBody req: RefreshRequest): TokenPair = auth.refresh(req.refreshToken)

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun logout(@Valid @RequestBody req: RefreshRequest) = auth.logout(req.refreshToken)
}
