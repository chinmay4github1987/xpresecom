package com.xpresecom.customer.application

import com.xpresecom.customer.api.CustomerApi
import com.xpresecom.customer.domain.ClothingSize
import com.xpresecom.customer.domain.CustomerProfile
import com.xpresecom.customer.infrastructure.CustomerProfileRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

data class ProfileUpdate(val preferredSize: ClothingSize?, val city: String?)

@Service
class CustomerProfileService(private val profiles: CustomerProfileRepository, private val clock: Clock) : CustomerApi {

    @Transactional(readOnly = true)
    override fun city(userId: UUID): String? = profiles.findById(userId).map { it.city }.orElse(null)

    /** A customer who has not saved preferences yet gets an empty, unsaved profile. */
    @Transactional(readOnly = true)
    fun get(userId: UUID): CustomerProfile =
        profiles.findById(userId).orElseGet { clock.instant().let { CustomerProfile(userId, createdAt = it, updatedAt = it) } }

    @Transactional
    fun update(userId: UUID, change: ProfileUpdate): CustomerProfile {
        val now = clock.instant()
        val profile = profiles.findById(userId).orElseGet { CustomerProfile(userId, createdAt = now, updatedAt = now) }
        profile.preferredSize = change.preferredSize
        profile.city = change.city?.trim()?.replace(Regex("\\s+"), " ")?.ifEmpty { null }
        profile.updatedAt = now
        return profiles.save(profile)
    }
}
