plugins {
    `java-library`
    id("org.jetbrains.kotlin.plugin.jpa")
}

dependencies {
    api(project(":platform"))
    implementation(project(":modules:catalog")) // api package only (ModuleBoundariesTest)
    implementation("org.springframework.boot:spring-boot-starter-security")
    implementation("org.springframework.boot:spring-boot-starter-oauth2-resource-server")

    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation(rootProject.libs.mockk)
}
