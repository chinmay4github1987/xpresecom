package com.xpresecom.android

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import com.xpresecom.mobile.App
import com.xpresecom.mobile.AppState
import com.xpresecom.mobile.XpresApi

class MainActivity : ComponentActivity() {
    private val state by lazy { AppState(XpresApi(BuildConfig.API_BASE_URL)) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (!state.back()) finish()
            }
        })
        setContent { App(state) }
    }
}
