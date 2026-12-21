package com.xpresecom.platform

import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.HttpStatusCode
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.MethodArgumentNotValidException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.context.request.WebRequest
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler
import java.net.URI

/** Expected business failures. Rendered as RFC 9457 problem+json, never as stack traces. */
open class DomainException(
    val status: HttpStatus,
    val title: String,
    override val message: String,
    val type: String = "about:blank",
    /** Field name -> message, rendered as `errors` like bean-validation failures. */
    val fieldErrors: Map<String, String> = emptyMap(),
) : RuntimeException(message)

/** Business-rule validation that spans fields (e.g. MRP below price): 422 with field errors. */
class FieldValidationException(fieldErrors: Map<String, String>) : DomainException(
    HttpStatus.UNPROCESSABLE_ENTITY, "Invalid request",
    fieldErrors.entries.joinToString("; ") { "${it.key}: ${it.value}" }, fieldErrors = fieldErrors,
)

@RestControllerAdvice
class ProblemHandler : ResponseEntityExceptionHandler() {

    @ExceptionHandler(DomainException::class)
    fun handleDomain(ex: DomainException): ResponseEntity<ProblemDetail> {
        val problem = ProblemDetail.forStatusAndDetail(ex.status, ex.message).apply {
            title = ex.title
            if (ex.type != "about:blank") type = URI.create(ex.type)
            if (ex.fieldErrors.isNotEmpty()) setProperty("errors", ex.fieldErrors)
        }
        return ResponseEntity.status(ex.status).body(problem)
    }

    /** Bean-validation failures: 422 with an `errors` map of field -> message, so clients can show them inline. */
    override fun handleMethodArgumentNotValid(
        ex: MethodArgumentNotValidException,
        headers: HttpHeaders,
        status: HttpStatusCode,
        request: WebRequest,
    ): ResponseEntity<Any>? {
        val errors = ex.bindingResult.fieldErrors.associate { it.field to (it.defaultMessage ?: "is invalid") }
        val problem = ProblemDetail.forStatusAndDetail(
            HttpStatus.UNPROCESSABLE_ENTITY,
            errors.entries.joinToString("; ") { "${it.key}: ${it.value}" },
        ).apply {
            title = "Invalid request"
            setProperty("errors", errors)
        }
        return ResponseEntity.unprocessableEntity().headers(headers).body(problem)
    }
    // Other framework errors (unreadable JSON, wrong method) are rendered as problem+json by ResponseEntityExceptionHandler.
}
