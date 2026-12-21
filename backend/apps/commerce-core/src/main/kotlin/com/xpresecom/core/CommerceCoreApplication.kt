package com.xpresecom.core

import com.xpresecom.identity.api.IdentityEvents
import org.apache.kafka.clients.admin.NewTopic
import org.springframework.kafka.config.TopicBuilder
import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.runApplication
import org.springframework.context.annotation.Bean
import org.springframework.data.jpa.repository.config.EnableJpaRepositories
import org.springframework.boot.persistence.autoconfigure.EntityScan
import org.springframework.scheduling.annotation.EnableScheduling
import java.time.Clock

@SpringBootApplication(scanBasePackages = ["com.xpresecom"])
@EnableJpaRepositories(basePackages = ["com.xpresecom"])
@EntityScan(basePackages = ["com.xpresecom"])
@EnableScheduling
class CommerceCoreApplication {
    @Bean
    fun clock(): Clock = Clock.systemUTC()

    /** Local Kafka has auto-create off, so topics are declared by their owning module. */
    @Bean
    fun identityTopic(): NewTopic = TopicBuilder.name(IdentityEvents.TOPIC).partitions(3).replicas(1).build()
}

fun main(args: Array<String>) {
    runApplication<CommerceCoreApplication>(*args)
}
