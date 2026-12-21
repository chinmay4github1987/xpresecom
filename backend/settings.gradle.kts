rootProject.name = "xpresecom-backend"

pluginManagement {
    repositories {
        gradlePluginPortal()
        mavenCentral()
    }
}

dependencyResolutionManagement {
    repositories {
        mavenCentral()
    }
}

include(
    ":platform",
    ":modules:identity",
    ":modules:customer",
    ":modules:catalog",
    ":modules:assistant",
    ":modules:cart",
    ":modules:order",
    ":apps:commerce-core",
    ":apps:api-gateway",
)
