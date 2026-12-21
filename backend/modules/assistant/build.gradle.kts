plugins {
    `java-library`
}

dependencies {
    api(project(":platform"))
    implementation(project(":modules:catalog")) // only its api package (enforced by ModuleBoundariesTest)
    implementation(rootProject.libs.anthropic)
    implementation("org.springframework.boot:spring-boot-starter-security")
    implementation("org.springframework.boot:spring-boot-starter-oauth2-resource-server")

    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation(rootProject.libs.mockk)
}
