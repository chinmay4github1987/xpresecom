package com.xpresecom.gateway

import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.runApplication
import org.springframework.cloud.gateway.filter.ratelimit.KeyResolver
import org.springframework.context.annotation.Bean
import reactor.core.publisher.Mono

@SpringBootApplication
class GatewayApplication {
    /** Rate-limit per client IP (behind a trusted proxy, switch to X-Forwarded-For handling). */
    @Bean
    fun ipKeyResolver(): KeyResolver = KeyResolver { exchange ->
        Mono.justOrEmpty(exchange.request.remoteAddress?.address?.hostAddress).defaultIfEmpty("unknown")
    }
}

fun main(args: Array<String>) {
    runApplication<GatewayApplication>(*args)
}
