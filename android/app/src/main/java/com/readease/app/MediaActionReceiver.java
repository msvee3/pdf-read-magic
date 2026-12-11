package com.readease.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Receives taps on the notification's playback buttons and forwards them to the web app. */
public class MediaActionReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent == null ? null : intent.getAction();
        if (action == null || !action.startsWith(MediaPlaybackService.CMD_ACTION_PREFIX)) return;
        String command = action.substring(MediaPlaybackService.CMD_ACTION_PREFIX.length());
        // If the web app is gone (activity destroyed), the controls would do nothing: remove them instead.
        if (!MediaPlaybackPlugin.dispatch(command)) {
            context.stopService(new Intent(context, MediaPlaybackService.class));
        }
    }
}
