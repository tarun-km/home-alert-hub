package org.opensourcearena.homealerthub;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SmsFallbackPlugin.class);
        super.onCreate(savedInstanceState);
        // Alarms must play without a tap first, and the WebView must keep its timers running.
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().getSettings().setMediaPlaybackRequiresUserGesture(false);
        }
    }
}
