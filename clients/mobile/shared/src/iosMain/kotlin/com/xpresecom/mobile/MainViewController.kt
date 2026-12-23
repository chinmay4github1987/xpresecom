package com.xpresecom.mobile

import androidx.compose.runtime.remember
import androidx.compose.ui.window.ComposeUIViewController
import platform.UIKit.UIViewController

/**
 * The iOS entry point, called from Swift (iosApp/iosApp/ContentView.swift). The simulator reaches the Mac's
 * gateway on localhost; a device needs the Mac's LAN address.
 */
fun MainViewController(apiBaseUrl: String = "http://localhost:8080/api/v1"): UIViewController =
    ComposeUIViewController { App(remember { AppState(XpresApi(apiBaseUrl)) }) }
