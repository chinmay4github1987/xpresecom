package com.xpresecom.customer.infrastructure

import com.xpresecom.customer.domain.CustomerProfile
import org.springframework.data.jpa.repository.JpaRepository
import java.util.UUID

interface CustomerProfileRepository : JpaRepository<CustomerProfile, UUID>
