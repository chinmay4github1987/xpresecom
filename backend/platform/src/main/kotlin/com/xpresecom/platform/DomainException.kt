package com.xpresecom.platform

import org.springframework.http.HttpStatus
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler
import java.net.URI

/** Expected business failures. Rendered as RFC 9457 problem+json, never as stack traces. */
open class DomainException(
    val status: HttpStatus,
    val title: String,
    override val message: String,
    val type: String = "about:blank",
) : RuntimeException(message)

@RestControllerAdvice
class ProblemHandler : ResponseEntityExceptionHandler() {

    @ExceptionHandler(DomainException::class)
    fun handleDomain(ex: DomainException): ResponseEntity<ProblemDetail> {
        val problem = ProblemDetail.forStatusAndDetail(ex.status, ex.message).apply {
            title = ex.title
            if (ex.type != "about:blank") type = URI.create(ex.type)
        }
        return ResponseEntity.status(ex.status).body(problem)
    }
    // Framework errors (validation, unreadable JSON) are rendered as problem+json by ResponseEntityExceptionHandler.
}
