package com.readease.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

/**
 * Keeps "read aloud" alive like a music player: a foreground service (so the app keeps running with the screen
 * off or in another app), a media-style notification with previous / play-pause / next / stop buttons, and a
 * MediaSession so lock-screen, Bluetooth and headset controls work. The speech itself is still driven by the web
 * app; every button is forwarded to it through {@link MediaPlaybackPlugin}.
 */
public class MediaPlaybackService extends Service {

    static final String ACTION_UPDATE = "com.readease.app.media.UPDATE";
    static final String EXTRA_TITLE = "title";
    static final String EXTRA_TEXT = "text";
    static final String EXTRA_PLAYING = "playing";

    static final String CMD_PLAY = "play";
    static final String CMD_PAUSE = "pause";
    static final String CMD_NEXT = "next";
    static final String CMD_PREVIOUS = "previous";
    static final String CMD_STOP = "stop";
    static final String CMD_ACTION_PREFIX = "com.readease.app.media.CMD_";

    /** True while the service instance exists (same process as the plugin). */
    static volatile boolean running = false;

    private static final String CHANNEL_ID = "readease_playback";
    private static final int NOTIFICATION_ID = 4711;
    private static final long WAKE_LOCK_MS = 6L * 60 * 60 * 1000;
    private static final long PAUSED_TIMEOUT_MS = 30L * 60 * 1000;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable pausedTimeout = () -> {
        // Left paused for a long time: tell the app to stop, and remove the notification.
        MediaPlaybackPlugin.dispatch(CMD_STOP);
        halt();
    };

    private MediaSession session;
    private PowerManager.WakeLock wakeLock;

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
        NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "Reading aloud", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("Playback controls while ReadEase reads a document aloud");
        channel.setShowBadge(false);
        getSystemService(NotificationManager.class).createNotificationChannel(channel);

        session = new MediaSession(this, "ReadEase");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { MediaPlaybackPlugin.dispatch(CMD_PLAY); }
            @Override public void onPause() { MediaPlaybackPlugin.dispatch(CMD_PAUSE); }
            @Override public void onSkipToNext() { MediaPlaybackPlugin.dispatch(CMD_NEXT); }
            @Override public void onSkipToPrevious() { MediaPlaybackPlugin.dispatch(CMD_PREVIOUS); }
            @Override public void onStop() { MediaPlaybackPlugin.dispatch(CMD_STOP); }
        });
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || !ACTION_UPDATE.equals(intent.getAction())) {
            // Restarted by the system without a session: nothing to show.
            halt();
            return START_NOT_STICKY;
        }
        String title = intent.getStringExtra(EXTRA_TITLE);
        String text = intent.getStringExtra(EXTRA_TEXT);
        boolean playing = intent.getBooleanExtra(EXTRA_PLAYING, true);
        render(title == null ? "ReadEase" : title, text == null ? "" : text, playing);
        return START_NOT_STICKY;
    }

    private void render(String title, String text, boolean playing) {
        Notification notification = buildNotification(title, text, playing);
        // Must be called every time the service is started with startForegroundService().
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }

        session.setMetadata(new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, text)
                .build());
        session.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
                        | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_STOP)
                .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                        PlaybackState.PLAYBACK_POSITION_UNKNOWN, playing ? 1f : 0f)
                .build());
        session.setActive(true);

        handler.removeCallbacks(pausedTimeout);
        if (playing) {
            acquireWakeLock();
        } else {
            releaseWakeLock();
            handler.postDelayed(pausedTimeout, PAUSED_TIMEOUT_MS);
        }
    }

    private Notification buildNotification(String title, String text, boolean playing) {
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (open != null) open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent content = open == null ? null
                : PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        Notification.Builder b = new Notification.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_readease)
                .setContentTitle(title)
                .setContentText(text)
                .setContentIntent(content)
                .setOnlyAlertOnce(true)
                .setShowWhen(false)
                .setOngoing(playing)
                .setCategory(Notification.CATEGORY_TRANSPORT)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .addAction(action(R.drawable.ic_media_previous, "Previous", CMD_PREVIOUS))
                .addAction(playing ? action(R.drawable.ic_media_pause, "Pause", CMD_PAUSE) : action(R.drawable.ic_media_play, "Play", CMD_PLAY))
                .addAction(action(R.drawable.ic_media_next, "Next", CMD_NEXT))
                .addAction(action(R.drawable.ic_media_stop, "Stop", CMD_STOP))
                .setStyle(new Notification.MediaStyle()
                        .setMediaSession(session.getSessionToken())
                        .setShowActionsInCompactView(0, 1, 2));
        return b.build();
    }

    private Notification.Action action(int iconRes, String label, String command) {
        Intent i = new Intent(this, MediaActionReceiver.class).setAction(CMD_ACTION_PREFIX + command);
        PendingIntent pi = PendingIntent.getBroadcast(this, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Action.Builder(Icon.createWithResource(this, iconRes), label, pi).build();
    }

    private void acquireWakeLock() {
        if (wakeLock == null) {
            PowerManager pm = getSystemService(PowerManager.class);
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ReadEase:readAloud");
            wakeLock.setReferenceCounted(false);
        }
        if (!wakeLock.isHeld()) wakeLock.acquire(WAKE_LOCK_MS);
    }

    private void releaseWakeLock() {
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
    }

    private void halt() {
        handler.removeCallbacks(pausedTimeout);
        releaseWakeLock();
        if (session != null) session.setActive(false);
        stopForeground(Service.STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    /** The user swiped the app away: the web app (and its speech) is gone, so remove the controls too. */
    @Override
    public void onTaskRemoved(Intent rootIntent) {
        halt();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        running = false;
        handler.removeCallbacks(pausedTimeout);
        releaseWakeLock();
        if (session != null) {
            session.setActive(false);
            session.release();
            session = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
