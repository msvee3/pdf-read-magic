package com.readease.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

/**
 * Web app side of the native read-aloud service.
 *
 *   start({ items: [{text, voiceId, lang}], index, rate, title })
 *   pause() / resume() / stop()
 *   seek({ index }) / setRate({ rate })
 *   getState()                         { state, index, total }
 *   "state" event                      { state: "playing" | "paused" | "idle" | "error", index, total, finished?, error? }
 */
@CapacitorPlugin(
    name = "ReadAloud",
    permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) }
)
public class ReadAloudPlugin extends Plugin {

    @Override
    public void load() {
        ReadAloudService.listener = (state, index, total, finished, error) -> {
            JSObject data = new JSObject();
            data.put("state", state);
            data.put("index", index);
            data.put("total", total);
            data.put("finished", finished);
            if (error != null) data.put("error", error);
            notifyListeners("state", data);
        };
    }

    @Override
    protected void handleOnDestroy() {
        // Playback carries on without the web view; just stop reporting to it.
        ReadAloudService.listener = null;
    }

    @PluginMethod
    public void start(PluginCall call) {
        // Android 13+: ask once so the playback controls can be shown. Reading works even if refused.
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") == PermissionState.PROMPT) {
            requestPermissionForAlias("notifications", call, "onNotificationPermission");
            return;
        }
        begin(call);
    }

    @PermissionCallback
    private void onNotificationPermission(PluginCall call) {
        begin(call);
    }

    private void begin(PluginCall call) {
        JSArray array = call.getArray("items");
        if (array == null || array.length() == 0) {
            call.reject("Nothing to read.");
            return;
        }
        List<ReadAloudService.Item> items = new ArrayList<>(array.length());
        try {
            for (int i = 0; i < array.length(); i++) {
                JSONObject o = array.getJSONObject(i);
                items.add(new ReadAloudService.Item(o.optString("text", ""), o.optInt("voiceId", -1), o.optString("lang", "")));
            }
        } catch (Exception e) {
            call.reject("Invalid reading list: " + e.getMessage());
            return;
        }
        int index = call.getInt("index", 0);
        float rate = call.getFloat("rate", 1f);
        String title = call.getString("title", "ReadEase");
        try {
            ReadAloudService.start(getContext(), items, index, rate, title);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not start reading: " + e.getMessage());
        }
    }

    @PluginMethod
    public void pause(PluginCall call) {
        ReadAloudService.command(ReadAloudService.CMD_PAUSE, 0f);
        call.resolve();
    }

    @PluginMethod
    public void resume(PluginCall call) {
        ReadAloudService.command(ReadAloudService.CMD_PLAY, 0f);
        call.resolve();
    }

    @PluginMethod
    public void seek(PluginCall call) {
        ReadAloudService.command("seek", call.getInt("index", 0));
        call.resolve();
    }

    @PluginMethod
    public void setRate(PluginCall call) {
        ReadAloudService.command("rate", call.getFloat("rate", 1f));
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        if (!ReadAloudService.command(ReadAloudService.CMD_STOP, 0f)) {
            Context context = getContext();
            context.stopService(new Intent(context, ReadAloudService.class));
        }
        call.resolve();
    }

    @PluginMethod
    public void getState(PluginCall call) {
        JSObject data = new JSObject();
        data.put("state", ReadAloudService.stateName);
        data.put("index", ReadAloudService.stateIndex);
        data.put("total", ReadAloudService.stateTotal);
        call.resolve(data);
    }
}
