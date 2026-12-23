import SwiftUI
import Shared

/// Hosts the shared Compose Multiplatform app (shared/src/commonMain/.../App.kt).
struct ComposeView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> UIViewController {
        // The simulator reaches the Mac's gateway on localhost; on a device use the Mac's LAN address.
        MainViewControllerKt.MainViewController(apiBaseUrl: "http://localhost:8080/api/v1")
    }

    func updateUIViewController(_ uiViewController: UIViewController, context: Context) {}
}

struct ContentView: View {
    var body: some View {
        ComposeView()
    }
}
