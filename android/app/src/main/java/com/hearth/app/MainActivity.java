package com.hearth.app;

import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.Window;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applyNativeRefreshRate();
    }

    @Override
    public void onResume() {
        super.onResume();
        applyNativeRefreshRate();
    }

    /**
     * Unlocks the device's highest supported native display refresh rate (90/120/144Hz)
     * at the current physical resolution for buttery-smooth Liquid Glass animations.
     */
    @SuppressWarnings("deprecation")
    private void applyNativeRefreshRate() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return;
        }
        Window window = getWindow();
        if (window == null) {
            return;
        }
        Display display = null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            display = getDisplay();
        }
        if (display == null) {
            WindowManager wm = getWindowManager();
            if (wm != null) {
                display = wm.getDefaultDisplay();
            }
        }
        if (display == null) {
            return;
        }
        Display.Mode currentMode = display.getMode();
        Display.Mode[] supportedModes = display.getSupportedModes();
        if (currentMode == null || supportedModes == null || supportedModes.length == 0) {
            return;
        }
        Display.Mode bestMode = currentMode;
        for (Display.Mode mode : supportedModes) {
            boolean sameResolution =
                mode.getPhysicalWidth() == currentMode.getPhysicalWidth()
                && mode.getPhysicalHeight() == currentMode.getPhysicalHeight();
            if (sameResolution && mode.getRefreshRate() > bestMode.getRefreshRate()) {
                bestMode = mode;
            }
        }
        WindowManager.LayoutParams params = window.getAttributes();
        if (params != null && params.preferredDisplayModeId != bestMode.getModeId()) {
            params.preferredDisplayModeId = bestMode.getModeId();
            window.setAttributes(params);
        }
    }
}
