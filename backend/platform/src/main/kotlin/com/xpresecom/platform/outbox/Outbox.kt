package com.xpresecom.platform.outbox

import com.xpresecom.platform.Ids
import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import org.hibernate.annotations.JdbcTypeCode
import org.hibernate.type.SqlTypes
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.json.JsonWriter
import org.springframework.data.domain.Limit
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.kafka.core.KafkaTemplate
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import java.time.Instant
import java.util.UUID
import java.util.concurrent.TimeUnit

/**
 * Transactional outbox: business code writes events in its own transaction,
 * the relay publishes them to Kafka afterwards. Consumers dedupe on event_id.
 */
@Entity
@Table(name = "outbox_events", schema = "platform")
class OutboxEvent(
    @Id val id: UUID,
    @Column(nullable = false) val topic: String,
    @Column(name = "aggregate_id", nullable = false) val aggregateId: String,
    @Column(name = "event_type", nullable = false) val eventType: String,
    @JdbcTypeCode(SqlTypes.JSON) @Column(nullable = false, columnDefinition = "jsonb") val payload: String,
    @Column(name = "created_at", nullable = false) val createdAt: Instant,
    @Column(name = "published_at") var publishedAt: Instant? = null,
    @Column(nullable = false) var attempts: Int = 0,
)

interface OutboxRepository : JpaRepository<OutboxEvent, UUID> {
    fun findByPublishedAtIsNullOrderByCreatedAtAsc(limit: Limit): List<OutboxEvent>
}

@Component
class OutboxWriter(private val repository: OutboxRepository) {
    private val json = JsonWriter.standard<Map<String, Any?>>()

    /** Must be called inside the caller's transaction (MANDATORY), so the event commits with the state change. */
    @Transactional(propagation = Propagation.MANDATORY)
    fun append(topic: String, eventType: String, aggregateId: String, payload: Map<String, Any?>): UUID {
        val id = Ids.uuidV7()
        val envelope = mapOf(
            "eventId" to id.toString(),
            "type" to eventType,
            "version" to 1,
            "occurredAt" to Instant.now().toString(),
            "aggregateId" to aggregateId,
            "payload" to payload,
        )
        repository.save(OutboxEvent(id, topic, aggregateId, eventType, json.writeToString(envelope), Instant.now()))
        return id
    }
}

@Component
class OutboxRelay(
    private val repository: OutboxRepository,
    private val kafka: KafkaTemplate<String, String>,
    @Value("\${xpresecom.outbox.batch-size:100}") private val batchSize: Int,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    @Scheduled(fixedDelayString = "\${xpresecom.outbox.poll-interval:1000}")
    @Transactional
    fun publishPending() {
        for (event in repository.findByPublishedAtIsNullOrderByCreatedAtAsc(Limit.of(batchSize))) {
            try {
                kafka.send(event.topic, event.aggregateId, event.payload).get(5, TimeUnit.SECONDS)
                event.publishedAt = Instant.now()
            } catch (ex: Exception) {
                event.attempts += 1
                log.warn("Outbox publish failed for {} (attempt {}): {}", event.id, event.attempts, ex.message)
                break // keep per-aggregate ordering; retry on next poll
            }
        }
    }
}
