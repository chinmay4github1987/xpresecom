package com.xpresecom.core

import com.tngtech.archunit.core.importer.ClassFileImporter
import com.tngtech.archunit.core.importer.ImportOption
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses
import org.junit.jupiter.api.Test

/** ADR-001: a module is reached only through its `api` package (or its events). */
class ModuleBoundariesTest {
    private val classes = ClassFileImporter()
        .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
        .importPackages("com.xpresecom")

    @Test
    fun `no one outside identity touches identity internals`() {
        noClasses().that().resideOutsideOfPackage("com.xpresecom.identity..")
            .should().dependOnClassesThat().resideInAnyPackage(
                "com.xpresecom.identity.domain..",
                "com.xpresecom.identity.application..",
                "com.xpresecom.identity.infrastructure..",
            )
            .check(classes)
    }

    @Test
    fun `no one outside customer touches customer internals`() {
        noClasses().that().resideOutsideOfPackage("com.xpresecom.customer..")
            .should().dependOnClassesThat().resideInAnyPackage(
                "com.xpresecom.customer.domain..",
                "com.xpresecom.customer.application..",
                "com.xpresecom.customer.infrastructure..",
            )
            .check(classes)
    }

    @Test
    fun `no one outside catalog touches catalog internals`() {
        noClasses().that().resideOutsideOfPackage("com.xpresecom.catalog..")
            .should().dependOnClassesThat().resideInAnyPackage(
                "com.xpresecom.catalog.domain..",
                "com.xpresecom.catalog.application..",
                "com.xpresecom.catalog.infrastructure..",
            )
            .check(classes)
    }

    @Test
    fun `no one outside cart touches cart internals`() {
        noClasses().that().resideOutsideOfPackage("com.xpresecom.cart..")
            .should().dependOnClassesThat().resideInAnyPackage(
                "com.xpresecom.cart.domain..",
                "com.xpresecom.cart.application..",
                "com.xpresecom.cart.infrastructure..",
            )
            .check(classes)
    }

    @Test
    fun `no one outside order touches order internals`() {
        noClasses().that().resideOutsideOfPackage("com.xpresecom.order..")
            .should().dependOnClassesThat().resideInAnyPackage(
                "com.xpresecom.order.domain..",
                "com.xpresecom.order.application..",
                "com.xpresecom.order.infrastructure..",
            )
            .check(classes)
    }

    @Test
    fun `no one outside review touches review internals`() {
        noClasses().that().resideOutsideOfPackage("com.xpresecom.review..")
            .should().dependOnClassesThat().resideInAnyPackage(
                "com.xpresecom.review.domain..",
                "com.xpresecom.review.application..",
                "com.xpresecom.review.infrastructure..",
            )
            .check(classes)
    }

    @Test
    fun `platform does not depend on business modules`() {
        noClasses().that().resideInAPackage("com.xpresecom.platform..")
            .should().dependOnClassesThat().resideInAnyPackage("com.xpresecom.identity..", "com.xpresecom.customer..", "com.xpresecom.catalog..", "com.xpresecom.assistant..", "com.xpresecom.cart..", "com.xpresecom.order..", "com.xpresecom.review..", "com.xpresecom.core..")
            .check(classes)
    }
}
