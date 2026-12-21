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
    ":apps:commerce-core",
    ":apps:api-gateway",
)
