package com.readease.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Bridge between the web app's text-to-speech and the Android media notification / foreground service.
 *
 *   update({ title, text, playing })  show or refresh the playback notification (starts the service)
 *   stop()                            remove it
 *   "action" event                    { action: "play" | "pause" | "next" | "previous" | "stop" }
 */
@CapacitorPlugin(
    name = "MediaPlayback",
    permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) }
)
public class MediaPlaybackPlugin extends Plugin {

    private static volatile MediaPlaybackPlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (instance == this) instance = null;
    }

    /** Forward a notification / headset button to the web app. Returns false when the web app is not running. */
    static boolean dispatch(String command) {
        MediaPlaybackPlugin plugin = instance;
        if (plugin == null) return false;
        JSObject data = new JSObject();
        data.put("action", command);
        plugin.notifyListeners("action", data);
        return true;
    }

    @PluginMethod
    public void update(PluginCall call) {
        boolean playing = Boolean.TRUE.equals(call.getBoolean("playing", true));
        // Android 13+: ask once, when reading starts, so the playback controls can be shown.
        if (playing && Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") == PermissionState.PROMPT) {
            requestPermissionForAlias("notifications", call, "onNotificationPermission");
            return;
        }
        send(call);
    }

    /** The service still works if the permission was refused (the notification is just hidden), so always continue. */
    @PermissionCallback
    private void onNotificationPermission(PluginCall call) {
        send(call);
    }

    private void send(PluginCall call) {
        Context context = getContext();
        Intent intent = new Intent(context, MediaPlaybackService.class)
            .setAction(MediaPlaybackService.ACTION_UPDATE)
            .putExtra(MediaPlaybackService.EXTRA_TITLE, call.getString("title", "ReadEase"))
            .putExtra(MediaPlaybackService.EXTRA_TEXT, call.getString("text", ""))
            .putExtra(MediaPlaybackService.EXTRA_PLAYING, Boolean.TRUE.equals(call.getBoolean("playing", true)));
        try {
            if (MediaPlaybackService.running) {
                // Already a foreground service: a plain start is allowed even while the app is in the background.
                context.startService(intent);
            } else {
                ContextCompat.startForegroundService(context, intent);
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not start the playback service: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Context context = getContext();
        context.stopService(new Intent(context, MediaPlaybackService.class));
        call.resolve();
    }
}
