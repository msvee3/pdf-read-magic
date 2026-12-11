package com.readease.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Receives taps on the notification's playback buttons and acts on the reading service directly. */
public class MediaActionReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent == null ? null : intent.getAction();
        if (action == null || !action.startsWith(ReadAloudService.CMD_ACTION_PREFIX)) return;
        String command = action.substring(ReadAloudService.CMD_ACTION_PREFIX.length());
        // Nothing is playing any more (stale notification): make sure the service is gone.
        if (!ReadAloudService.command(command, 0f)) {
            context.stopService(new Intent(context, ReadAloudService.class));
        }
    }
}
