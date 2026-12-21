plugins {
    `java-library`
    id("org.jetbrains.kotlin.plugin.jpa")
}

dependencies {
    api(project(":platform"))
    // api packages only (ModuleBoundariesTest)
    implementation(project(":modules:catalog"))
    implementation(project(":modules:identity"))
    implementation(project(":modules:customer"))
    implementation(project(":modules:order"))
    implementation("org.springframework.boot:spring-boot-starter-security")
    implementation("org.springframework.boot:spring-boot-starter-oauth2-resource-server")

    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation(rootProject.libs.mockk)
}
