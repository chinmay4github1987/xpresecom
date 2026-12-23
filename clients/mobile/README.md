# XpresEcom mobile (Android and iOS)

One Kotlin Multiplatform app: the UI (Compose Multiplatform) and the API client live in `shared/` and run on both
platforms; `androidApp/` and `iosApp/` are thin shells. Features: browse and search the catalogue by department,
see a product's photo in each colour, pick a size, sign in or create an account, add to and manage the bag.
Checkout and payment stay on the web for now. Tokens are kept in memory only, so the app asks you to sign in
again after a restart.

The apps talk to the API gateway (`backend`, port 8080), so start the backend first (see `backend/README.md`).

## Android

Needs JDK 17+ and the Android SDK (platform 36). `local.properties` must point at the SDK (`sdk.dir=...`).

```bash
./gradlew :shared:testDebugUnitTest      # shared API client tests
./gradlew :androidApp:assembleDebug      # androidApp/build/outputs/apk/debug/androidApp-debug.apk
./gradlew :androidApp:installDebug       # onto a running emulator or a USB-connected phone
```

The emulator reaches the PC's gateway at `10.0.2.2:8080` (the default). For a phone on the same Wi-Fi, build with
`-PapiBaseUrl=https://<host>/api/v1`; plain HTTP is allowed only to `10.0.2.2` and `localhost`
(`res/xml/network_security_config.xml`), so serve the gateway over HTTPS or use `adb reverse tcp:8080 tcp:8080`
with `-PapiBaseUrl=http://localhost:8080/api/v1`.

## iOS

Needs a Mac with Xcode 16+ (Kotlin/Native cannot build iOS frameworks on Windows or Linux; on those machines the
iOS targets are skipped).

```bash
cd iosApp
brew install xcodegen && xcodegen generate   # writes iosApp.xcodeproj from project.yml
open iosApp.xcodeproj                        # pick a simulator and Run
```

The Xcode build runs `./gradlew :shared:embedAndSignAppleFrameworkForXcode` first to build the shared framework.
The simulator reaches the Mac's gateway on `localhost:8080`; for a device, change the URL in `ContentView.swift`.
