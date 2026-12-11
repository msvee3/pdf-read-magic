package com.readease.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import androidx.core.content.ContextCompat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

/**
 * Reads a document aloud entirely in native code, like a music player.
 *
 * The web app hands over the whole list of paragraphs once. This foreground service owns its own TextToSpeech engine,
 * the queue and the position, so speech carries on with the screen off or the app in the background, with no help from
 * the web view. The notification, lock screen, Bluetooth and headset buttons all act on it directly, and every change
 * of state is reported back to the web app (when it is running) through {@link #listener}.
 *
 * All state is touched on the main thread only; text-to-speech callbacks are posted there.
 */
public class ReadAloudService extends Service {

    /** One paragraph to read. {@code voiceId} is the index in the engine's voices sorted by name, or -1 for the default. */
    static final class Item {
        final String text;
        final int voiceId;
        final String lang;

        Item(String text, int voiceId, String lang) {
            this.text = text == null ? "" : text;
            this.voiceId = voiceId;
            this.lang = lang == null || lang.isEmpty() ? "en-US" : lang;
        }
    }

    interface Listener {
        /** state is "playing", "paused", "idle" or "error". */
        void onState(String state, int index, int total, boolean finished, String error);
    }

    static final String ACTION_START = "com.readease.app.readaloud.START";
    static final String CMD_PLAY = "play";
    static final String CMD_PAUSE = "pause";
    static final String CMD_NEXT = "next";
    static final String CMD_PREVIOUS = "previous";
    static final String CMD_STOP = "stop";
    static final String CMD_ACTION_PREFIX = "com.readease.app.readaloud.CMD_";

    static volatile Listener listener;
    static volatile String stateName = "idle";
    static volatile int stateIndex = 0;
    static volatile int stateTotal = 0;

    private static volatile ReadAloudService instance;
    private static final Object PENDING_LOCK = new Object();
    private static List<Item> pendingItems;
    private static int pendingIndex;
    private static float pendingRate = 1f;
    private static String pendingTitle = "";

    private static final String CHANNEL_ID = "readease_playback";
    private static final int NOTIFICATION_ID = 4711;
    private static final int LOOKAHEAD = 10;
    private static final int MAX_CHUNK = 1500;
    private static final long WAKE_LOCK_MS = 6L * 60 * 60 * 1000;
    private static final long PAUSED_TIMEOUT_MS = 30L * 60 * 1000;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable pausedTimeout = () -> {
        halt();
        emit("idle", false, null);
    };

    private MediaSession session;
    private PowerManager.WakeLock wakeLock;
    private AudioManager audioManager;
    private AudioFocusRequest focusRequest;
    private boolean resumeOnFocusGain;
    private boolean noisyRegistered;

    private TextToSpeech tts;
    private boolean ttsReady;
    private boolean ttsFailed;
    private boolean startWhenReady;
    private List<Voice> sortedVoices;

    private List<Item> items = new ArrayList<>();
    private int index;
    private float rate = 1f;
    private String title = "";
    private boolean playing;
    private boolean active;
    private int gen;
    /** Highest paragraph looked at for queueing, and highest that actually produced speech. */
    private int scanned;
    private int lastQueued;

    // ------------------------------------------------------------------ public API (any thread)

    static void start(Context context, List<Item> items, int index, float rate, String title) {
        synchronized (PENDING_LOCK) {
            pendingItems = items;
            pendingIndex = index;
            pendingRate = rate;
            pendingTitle = title;
        }
        Intent intent = new Intent(context, ReadAloudService.class).setAction(ACTION_START);
        ContextCompat.startForegroundService(context, intent);
    }

    /** Run a transport command. Returns false when nothing is playing. */
    static boolean command(String cmd, float arg) {
        final ReadAloudService s = instance;
        if (s == null) return false;
        s.handler.post(() -> s.handle(cmd, arg));
        return true;
    }

    // ------------------------------------------------------------------ lifecycle

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        audioManager = getSystemService(AudioManager.class);
        NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "Reading aloud", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("Playback controls while ReadEase reads a document aloud");
        channel.setShowBadge(false);
        getSystemService(NotificationManager.class).createNotificationChannel(channel);

        session = new MediaSession(this, "ReadEase");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { handle(CMD_PLAY, 0f); }
            @Override public void onPause() { handle(CMD_PAUSE, 0f); }
            @Override public void onSkipToNext() { handle(CMD_NEXT, 0f); }
            @Override public void onSkipToPrevious() { handle(CMD_PREVIOUS, 0f); }
            @Override public void onStop() { handle(CMD_STOP, 0f); }
        });

        tts = new TextToSpeech(getApplicationContext(), status -> handler.post(() -> onTtsInit(status)));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || !ACTION_START.equals(intent.getAction())) {
            // Restarted by the system without a session: nothing to read.
            halt();
            return START_NOT_STICKY;
        }
        List<Item> list;
        int start;
        float r;
        String t;
        synchronized (PENDING_LOCK) {
            list = pendingItems;
            start = pendingIndex;
            r = pendingRate;
            t = pendingTitle;
            pendingItems = null;
        }
        // startForeground must follow every startForegroundService, even if there turns out to be nothing to read.
        items = list == null ? new ArrayList<>() : list;
        title = t == null || t.isEmpty() ? "ReadEase" : t;
        index = Math.max(0, Math.min(start, Math.max(0, items.size() - 1)));
        rate = r;
        playing = true;
        active = true;
        showForeground();
        if (items.isEmpty()) {
            halt();
            emit("idle", true, null);
            return START_NOT_STICKY;
        }
        gen++;
        if (ttsFailed) {
            fail("Text-to-speech is not available on this device.");
        } else if (ttsReady) {
            beginPlayback();
        } else {
            startWhenReady = true;
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        instance = null;
        stateName = "idle";
        handler.removeCallbacksAndMessages(null);
        unregisterNoisy();
        abandonFocus();
        releaseWakeLock();
        if (tts != null) {
            tts.stop();
            tts.shutdown();
            tts = null;
        }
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

    // ------------------------------------------------------------------ text-to-speech

    private void onTtsInit(int status) {
        if (tts == null) return;
        if (status != TextToSpeech.SUCCESS) {
            ttsFailed = true;
            if (active) fail("Text-to-speech is not available on this device.");
            return;
        }
        tts.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build());
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { handler.post(() -> onUtteranceStart(id)); }
            @Override public void onDone(String id) { handler.post(() -> onUtteranceDone(id)); }
            @Override public void onError(String id) { handler.post(() -> onUtteranceError(id)); }
        });
        ttsReady = true;
        if (startWhenReady) {
            startWhenReady = false;
            if (active && playing) beginPlayback();
        }
    }

    private void beginPlayback() {
        requestFocus();
        registerNoisy();
        acquireWakeLock();
        speakFrom(index);
    }

    /** Stop whatever is queued and read from paragraph {@code from} onwards. */
    private void speakFrom(int from) {
        gen++;
        tts.stop();
        tts.setSpeechRate(rate);
        int p = from;
        while (p < items.size() && items.get(p).text.trim().isEmpty()) p++;
        if (p >= items.size()) {
            finish();
            return;
        }
        index = p;
        scanned = p - 1;
        lastQueued = -1;
        if (!queueUpTo(p)) return; // failed; fail() already reported
        topUp();
        render();
        emit("playing", false, null);
    }

    /** Queue paragraph {@code p}; false when it cannot be spoken (and the failure has been reported). */
    private boolean queueUpTo(int p) {
        Item item = items.get(p);
        String failure = applyVoice(item);
        if (failure != null) {
            fail(failure);
            return false;
        }
        scanned = p;
        List<String> chunks = chunk(item.text, MAX_CHUNK);
        for (int c = 0; c < chunks.size(); c++) {
            String id = gen + ":" + p + ":" + c + ":" + (c == chunks.size() - 1 ? 1 : 0);
            tts.speak(chunks.get(c), TextToSpeech.QUEUE_ADD, null, id);
        }
        if (!chunks.isEmpty()) lastQueued = p;
        return true;
    }

    /** Keep a few paragraphs queued ahead so there is never a gap between them. */
    private void topUp() {
        while (scanned + 1 < items.size() && scanned + 1 <= index + LOOKAHEAD) {
            int next = scanned + 1;
            Item item = items.get(next);
            if (item.text.trim().isEmpty()) {
                scanned = next;
                continue;
            }
            // A paragraph that needs a voice that is missing is left for when it becomes current.
            if (applyVoice(item) != null) return;
            queueUpTo(next);
        }
    }

    /** Returns a user-facing message when the paragraph's voice or language is unavailable, else null. */
    private String applyVoice(Item item) {
        if (item.voiceId >= 0) {
            if (sortedVoices == null) {
                List<Voice> list = new ArrayList<>();
                try {
                    if (tts.getVoices() != null) list.addAll(tts.getVoices());
                } catch (RuntimeException ignored) {
                    // Some engines throw while listing voices; fall back to the language below.
                }
                Collections.sort(list, new Comparator<Voice>() {
                    @Override public int compare(Voice a, Voice b) { return a.getName().compareTo(b.getName()); }
                });
                sortedVoices = list;
            }
            if (item.voiceId < sortedVoices.size()
                    && tts.setVoice(sortedVoices.get(item.voiceId)) == TextToSpeech.SUCCESS) {
                return null;
            }
        }
        int result = tts.setLanguage(Locale.forLanguageTag(item.lang));
        if (result == TextToSpeech.LANG_MISSING_DATA || result == TextToSpeech.LANG_NOT_SUPPORTED) {
            return "No text-to-speech voice is installed for \"" + item.lang + "\". Install one in your phone's text-to-speech settings.";
        }
        return null;
    }

    private void onUtteranceStart(String id) {
        int[] u = parse(id);
        if (u == null || u[0] != gen || !playing) return;
        if (u[1] != index) {
            index = u[1];
            render();
            emit("playing", false, null);
        }
        topUp();
    }

    private void onUtteranceDone(String id) {
        int[] u = parse(id);
        if (u == null || u[0] != gen || !playing) return;
        if (u[3] != 1) return;
        topUp();
        // Everything queued has been read.
        if (u[1] == lastQueued) {
            int next = scanned + 1;
            if (next >= items.size()) {
                finish();
            } else {
                speakFrom(next);
            }
        }
    }

    private void onUtteranceError(String id) {
        int[] u = parse(id);
        if (u == null || u[0] != gen || !playing) return;
        fail("Text-to-speech stopped with an error.");
    }

    /** "gen:p:c:last" -> ints, or null. */
    private static int[] parse(String id) {
        if (id == null) return null;
        String[] parts = id.split(":");
        if (parts.length != 4) return null;
        try {
            return new int[] { Integer.parseInt(parts[0]), Integer.parseInt(parts[1]), Integer.parseInt(parts[2]), Integer.parseInt(parts[3]) };
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /** Split into pieces the engine accepts, preferring to cut after a sentence end, then at a space. */
    static List<String> chunk(String text, int max) {
        List<String> out = new ArrayList<>();
        String rest = text.trim();
        while (!rest.isEmpty()) {
            if (rest.length() <= max) {
                out.add(rest);
                break;
            }
            int cut = -1;
            for (int i = max; i > max / 2; i--) {
                char c = rest.charAt(i - 1);
                if (c == '.' || c == '!' || c == '?' || c == '\n' || c == '…' || c == '।') {
                    cut = i;
                    break;
                }
            }
            if (cut < 0) {
                for (int i = max; i > max / 2; i--) {
                    if (Character.isWhitespace(rest.charAt(i - 1))) {
                        cut = i;
                        break;
                    }
                }
            }
            if (cut < 0) cut = max;
            String piece = rest.substring(0, cut).trim();
            if (!piece.isEmpty()) out.add(piece);
            rest = rest.substring(cut).trim();
        }
        return out;
    }

    // ------------------------------------------------------------------ transport

    private void handle(String cmd, float arg) {
        if (!active) return;
        switch (cmd) {
            case CMD_PAUSE:
                pause(false);
                break;
            case CMD_PLAY:
                resume();
                break;
            case CMD_NEXT:
                jump(index + 1);
                break;
            case CMD_PREVIOUS:
                jump(index - 1);
                break;
            case "seek":
                jump((int) arg);
                break;
            case "rate":
                rate = arg;
                if (ttsReady) tts.setSpeechRate(rate);
                if (playing && ttsReady) speakFrom(index);
                break;
            case CMD_STOP:
                halt();
                emit("idle", false, null);
                break;
            default:
                break;
        }
    }

    private void pause(boolean transientLoss) {
        if (!playing) return;
        playing = false;
        resumeOnFocusGain = transientLoss;
        gen++;
        if (tts != null) tts.stop();
        releaseWakeLock();
        render();
        handler.removeCallbacks(pausedTimeout);
        handler.postDelayed(pausedTimeout, PAUSED_TIMEOUT_MS);
        emit("paused", false, null);
    }

    private void resume() {
        if (playing || !ttsReady) return;
        playing = true;
        resumeOnFocusGain = false;
        handler.removeCallbacks(pausedTimeout);
        beginPlayback();
    }

    private void jump(int to) {
        if (to < 0 || to >= items.size()) return;
        index = to;
        if (playing && ttsReady) {
            speakFrom(to);
        } else {
            render();
            emit("paused", false, null);
        }
    }

    private void finish() {
        halt();
        emit("idle", true, null);
    }

    private void fail(String message) {
        gen++;
        if (tts != null) tts.stop();
        halt();
        emit("error", false, message);
    }

    /** Tear everything down and stop the service. */
    private void halt() {
        active = false;
        playing = false;
        startWhenReady = false;
        gen++;
        handler.removeCallbacks(pausedTimeout);
        if (tts != null && ttsReady) tts.stop();
        unregisterNoisy();
        abandonFocus();
        releaseWakeLock();
        if (session != null) session.setActive(false);
        stopForeground(Service.STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    private void emit(String state, boolean finished, String error) {
        stateName = state;
        stateIndex = index;
        stateTotal = items.size();
        Listener l = listener;
        if (l != null) l.onState(state, index, items.size(), finished, error);
    }

    // ------------------------------------------------------------------ audio focus, headphones, wake lock

    private final AudioManager.OnAudioFocusChangeListener focusListener = change -> handler.post(() -> {
        if (!active) return;
        if (change == AudioManager.AUDIOFOCUS_LOSS) {
            pause(false);
        } else if (change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            pause(true);
        } else if (change == AudioManager.AUDIOFOCUS_GAIN && resumeOnFocusGain) {
            resume();
        }
    });

    private void requestFocus() {
        if (focusRequest == null) {
            focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_MEDIA)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                            .build())
                    .setOnAudioFocusChangeListener(focusListener, handler)
                    .build();
        }
        audioManager.requestAudioFocus(focusRequest);
    }

    private void abandonFocus() {
        if (focusRequest != null && audioManager != null) audioManager.abandonAudioFocusRequest(focusRequest);
    }

    private final BroadcastReceiver noisyReceiver = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            // Headphones unplugged or Bluetooth disconnected: do not blast the speaker.
            pause(false);
        }
    };

    private void registerNoisy() {
        if (noisyRegistered) return;
        registerReceiver(noisyReceiver, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
        noisyRegistered = true;
    }

    private void unregisterNoisy() {
        if (!noisyRegistered) return;
        try {
            unregisterReceiver(noisyReceiver);
        } catch (IllegalArgumentException ignored) {
            // Already unregistered.
        }
        noisyRegistered = false;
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

    // ------------------------------------------------------------------ notification / media session

    private String snippet() {
        if (index < 0 || index >= items.size()) return "";
        String t = items.get(index).text.trim().replaceAll("\\s+", " ");
        return t.length() > 120 ? t.substring(0, 120) + "…" : t;
    }

    private void showForeground() {
        Notification n = buildNotification();
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(NOTIFICATION_ID, n);
        }
        updateSession();
    }

    /** Refresh the notification and media session for the current paragraph / play state. */
    private void render() {
        if (!active) return;
        getSystemService(NotificationManager.class).notify(NOTIFICATION_ID, buildNotification());
        updateSession();
    }

    private void updateSession() {
        if (session == null) return;
        session.setMetadata(new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, snippet())
                .build());
        session.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
                        | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_STOP)
                .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                        PlaybackState.PLAYBACK_POSITION_UNKNOWN, playing ? 1f : 0f)
                .build());
        session.setActive(true);
    }

    private Notification buildNotification() {
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (open != null) open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent content = open == null ? null
                : PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        Notification.Builder b = new Notification.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_readease)
                .setContentTitle(title)
                .setContentText(snippet())
                .setContentIntent(content)
                .setOnlyAlertOnce(true)
                .setShowWhen(false)
                .setOngoing(playing)
                .setCategory(Notification.CATEGORY_TRANSPORT)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .addAction(action(R.drawable.ic_media_previous, "Previous", CMD_PREVIOUS))
                .addAction(playing ? action(R.drawable.ic_media_pause, "Pause", CMD_PAUSE) : action(R.drawable.ic_media_play, "Play", CMD_PLAY))
                .addAction(action(R.drawable.ic_media_next, "Next", CMD_NEXT))
                .addAction(action(R.drawable.ic_media_stop, "Stop", CMD_STOP));
        if (session != null) {
            b.setStyle(new Notification.MediaStyle()
                    .setMediaSession(session.getSessionToken())
                    .setShowActionsInCompactView(0, 1, 2));
        }
        return b.build();
    }

    private Notification.Action action(int iconRes, String label, String command) {
        Intent i = new Intent(this, MediaActionReceiver.class).setAction(CMD_ACTION_PREFIX + command);
        PendingIntent pi = PendingIntent.getBroadcast(this, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Action.Builder(Icon.createWithResource(this, iconRes), label, pi).build();
    }
}
