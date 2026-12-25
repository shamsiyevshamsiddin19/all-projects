package uz.meningtv.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import androidx.media3.common.*;
import androidx.media3.datasource.*;
import androidx.media3.exoplayer.*;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.PlayerView;
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy;
import androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy.LoadErrorInfo;
import java.util.Locale;

final class Playback implements Player.Listener {
    interface Status { void show(String message, boolean retry, boolean playing); }
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ConnectivityManager network;
    private final SharedPreferences prefs;
    private final PlayerView screen;
    private final Status status;
    private final ExoPlayer player;
    private Catalog.Channel channel;
    private int source, attempts, cycles;
    private boolean paused, failed, waiting;
    private final Runnable timeout = () -> failure(false);
    private final Runnable reconnect = this::load;

    Playback(PlayerView screen, SharedPreferences prefs, Status status) {
        this.screen = screen;
        this.prefs = prefs;
        this.status = status;
        Context c = screen.getContext();
        network = c.getSystemService(ConnectivityManager.class);
        DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory()
            .setUserAgent("MeningTV/2.0").setConnectTimeoutMs(12000).setReadTimeoutMs(20000)
            .setAllowCrossProtocolRedirects(true);
        DataSource.Factory sources = new ResolvingDataSource.Factory(http, data -> {
            Uri uri = data.uri;
            if (uri.getHost()==null || uri.getHost().startsWith("zabava-block-")
                    || uri.getPath()!=null && uri.getPath().toLowerCase(Locale.ROOT).contains("/blocked/"))
                throw new java.io.FileNotFoundException("Efir cheklangan");
            return data;
        });
        // A missing playlist should go straight to the next source. Live fragments
        // can appear late, so keep Media3's normal fragment retry policy.
        DefaultLoadErrorHandlingPolicy policy = new DefaultLoadErrorHandlingPolicy() {
            @Override public long getRetryDelayMsFor(LoadErrorInfo info) {
                if(info.mediaLoadData.dataType==C.DATA_TYPE_MANIFEST &&
                        info.exception instanceof HttpDataSource.InvalidResponseCodeException bad &&
                        permanent(bad.responseCode)) return C.TIME_UNSET;
                return super.getRetryDelayMsFor(info);
            }
        };
        player = new ExoPlayer.Builder(c)
            .setMediaSourceFactory(new DefaultMediaSourceFactory(c).setDataSourceFactory(sources).setLoadErrorHandlingPolicy(policy))
            .setLoadControl(new DefaultLoadControl.Builder()
                .setBufferDurationsMs(30000,60000,1800,5000)
                .setPrioritizeTimeOverSizeThresholds(true).build()).build();
        player.setAudioAttributes(AudioAttributes.DEFAULT,true);
        player.setHandleAudioBecomingNoisy(true);
        player.addListener(this);
        screen.setPlayer(player);
        quality(prefs.getInt("quality",1));
    }

    void quality(int mode) {
        prefs.edit().putInt("quality",mode).apply();
        player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon()
            .setPreferredAudioLanguages("uz","ru")
            .setForceLowestBitrate(mode==0).setForceHighestSupportedBitrate(mode==2).build());
    }
    void select(Catalog.Channel item, int index) {
        channel = item;
        source = Math.floorMod(index,item.urls.length);
        cycles = attempts = 0;
        paused = false;
        load();
    }
    int source() { return source; }
    boolean paused() { return paused; }

    private void cancel() {
        handler.removeCallbacks(timeout);
        handler.removeCallbacks(reconnect);
    }
    private boolean online() {
        NetworkCapabilities caps = network.getNetworkCapabilities(network.getActiveNetwork());
        return caps!=null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }
    private void load() {
        cancel();
        failed = false;
        waiting = false;
        player.stop();
        player.clearMediaItems();
        if (!online()) {
            waiting = true;
            status.show("Internetga ulanish kutilmoqda…",false,false);
            handler.postDelayed(reconnect,2500);
            return;
        }
        String url = channel.urls[source];
        MediaItem.Builder item = new MediaItem.Builder().setUri(url)
            .setLiveConfiguration(new MediaItem.LiveConfiguration.Builder().setTargetOffsetMs(20000).build());
        if (!url.toLowerCase(Locale.ROOT).contains(".mp4")) item.setMimeType(MimeTypes.APPLICATION_M3U8);
        player.setMediaItem(item.build());
        player.prepare();
        player.play();
    }
    private void failure(boolean permanent) {
        if (waiting || failed || paused) return;
        cancel();
        waiting = true;
        player.stop();
        if (!online()) { load(); return; }
        if (++attempts < channel.urls.length) {
            source = (source+1)%channel.urls.length;
            status.show("Zaxira manba tekshirilmoqda…",false,false);
            handler.postDelayed(reconnect,250);
        } else if (!permanent && cycles<2) {
            attempts = 0;
            cycles++;
            status.show("Qayta ulanmoqda…",false,false);
            handler.postDelayed(reconnect,cycles*2500L);
        } else {
            failed = true;
            waiting = false;
            status.show(permanent ? "Manba bu efirni taqdim etmayapti" : "Efir vaqtincha mavjud emas",true,false);
        }
    }
    private static boolean permanent(int code) {
        return code==401 || code==403 || code==404 || code==410 || code==451;
    }
    @Override public void onPlayerError(PlaybackException e) {
        for (Throwable cause=e; cause!=null; cause=cause.getCause()) {
            if (cause instanceof HttpDataSource.InvalidResponseCodeException bad) {
                int code = bad.responseCode;
                if (permanent(code)) {
                    failure(true); return;
                }
            }
            if (cause instanceof java.io.FileNotFoundException) { failure(true); return; }
        }
        failure(false);
    }
    @Override public void onPlaybackStateChanged(int state) {
        if (waiting || paused || failed) return;
        handler.removeCallbacks(timeout);
        if (state==Player.STATE_BUFFERING) {
            status.show(source==0 ? "Efirga ulanmoqda…" : "Zaxira manbaga ulanmoqda…",false,false);
            handler.postDelayed(timeout,30000);
        } else if (state==Player.STATE_READY) {
            prefs.edit().putString("last",channel.id).putInt("source."+channel.id,source).apply();
            status.show("",false,player.isPlaying());
        } else if (state==Player.STATE_ENDED) failure(false);
    }
    @Override public void onIsPlayingChanged(boolean playing) {
        if (playing) {
            attempts = cycles = 0;
            status.show("",false,true);
        } else if (!waiting && !failed && player.getPlaybackState()==Player.STATE_READY) {
            status.show("Pauza",false,false);
        }
    }
    @Override public void onPlayWhenReadyChanged(boolean ready, int reason) {
        if (!ready && !waiting && !failed) {
            paused = true;
            cancel();
            status.show("Pauza",false,false);
        }
    }
    void toggle() {
        if (failed || waiting || player.getPlayerError()!=null) select(channel,source);
        else if (paused || !player.getPlayWhenReady()) {
            paused = false;
            player.play();
            onPlaybackStateChanged(player.getPlaybackState());
        } else player.pause();
    }
    void release() {
        cancel();
        player.removeListener(this);
        screen.setPlayer(null);
        player.release();
    }
}
