package com.xpresecom.review.web

import com.xpresecom.review.application.ProductReviews
import com.xpresecom.review.application.ReviewService
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

data class ReviewRequest(val rating: Int? = null, val comment: String? = null)

/** Reading is public; writing needs a signed-in account (the security config permits only the GET). */
@RestController
@RequestMapping("/api/v1/products/{productId}/reviews")
class ReviewController(private val reviews: ReviewService) {

    @GetMapping
    fun list(@PathVariable productId: UUID, @AuthenticationPrincipal jwt: Jwt?): ProductReviews =
        reviews.forProduct(productId, jwt?.let { UUID.fromString(it.subject) })

    @PutMapping("/me")
    fun write(@PathVariable productId: UUID, @AuthenticationPrincipal jwt: Jwt, @RequestBody req: ReviewRequest): ProductReviews =
        reviews.write(productId, UUID.fromString(jwt.subject), req.rating, req.comment)

    @DeleteMapping("/me")
    fun delete(@PathVariable productId: UUID, @AuthenticationPrincipal jwt: Jwt): ProductReviews =
        reviews.delete(productId, UUID.fromString(jwt.subject))
}
