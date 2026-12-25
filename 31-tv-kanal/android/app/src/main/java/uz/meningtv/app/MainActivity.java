package uz.meningtv.app;

import android.app.*;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.os.*;
import android.view.*;
import android.widget.*;
import androidx.media3.ui.PlayerView;
import java.util.*;
import static uz.meningtv.app.Ui.*;

public final class MainActivity extends Activity {
    private final String[] qualities={"Tejamkor","Avto","Yuqori"};
    private Ui ui;
    private SharedPreferences prefs;
    private Playback playback;
    private ChannelBrowser browser;
    private LinearLayout root,controls;
    private FrameLayout stage;
    private PlayerView screen;
    private TextView title,source,quality,badge,message,retry;
    private ImageButton pause,star,expand;
    private boolean wide,playing,paused;
    Catalog.Channel current;
    Set<String> favorites;
    private final Runnable hide=()->{ if(wide && playing) { controls.setVisibility(View.GONE); badge.setVisibility(View.GONE); } };

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        ui=new Ui(this);
        prefs=getSharedPreferences("tv",MODE_PRIVATE);
        favorites=new HashSet<>(prefs.getStringSet("stars",Collections.emptySet()));
        Catalog catalog=new Catalog(this);
        current=catalog.all.get(0);
        String last=prefs.getString("last","");
        for(Catalog.Channel c:catalog.all) if(c.id.equals(last)) current=c;
        root=ui.line(false);
        root.setGravity(Gravity.TOP);
        root.setBackgroundColor(BG);
        root.setFocusableInTouchMode(true);
        stage=new FrameLayout(this);
        stage.setBackgroundColor(0xff000000);
        root.addView(stage,FULL,ui.dp(214));
        screen=new PlayerView(this);
        screen.setUseController(false);
        stage.addView(screen,FULL,FULL);
        screen.setOnClickListener(v->{
            if(wide && controls.getVisibility()==View.VISIBLE && playing) hide.run();
            else reveal();
        });
        LinearLayout notice=ui.line(false);
        notice.setGravity(Gravity.CENTER);
        message=ui.text("",15,WHITE,true);
        message.setGravity(Gravity.CENTER);
        message.setSingleLine(false);
        message.setBackground(ui.box(0xdc0b1119,12));
        message.setPadding(ui.dp(14),ui.dp(9),ui.dp(14),ui.dp(9));
        notice.addView(message,WRAP,WRAP);
        retry=ui.pill("Qayta urinish",v->play(current));
        retry.setBackground(ui.box(MINT,22));
        retry.setTextColor(BG);
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(WRAP,ui.dp(42));
        p.topMargin=ui.dp(10);
        notice.addView(retry,p);
        stage.addView(notice,new FrameLayout.LayoutParams(WRAP,WRAP,Gravity.CENTER));
        badge=ui.text("",11,WHITE,true);
        badge.setPadding(ui.dp(9),0,ui.dp(9),0);
        badge.setBackground(ui.box(0xbb0c1018,8));
        FrameLayout.LayoutParams pin=new FrameLayout.LayoutParams(WRAP,ui.dp(25),Gravity.LEFT|Gravity.TOP);
        pin.setMargins(ui.dp(12),ui.dp(12),0,0);
        stage.addView(badge,pin);
        buildControls();
        browser=new ChannelBrowser(this,ui,catalog);
        root.addView(browser.panel,new LinearLayout.LayoutParams(FULL,0,1));
        setContentView(root);
        root.setOnApplyWindowInsetsListener((v,insets)->{
            if(!wide) {
                boolean keyboard=insets.getSystemWindowInsetBottom()>ui.dp(120);
                int h=Math.min(getResources().getDisplayMetrics().widthPixels*9/16,
                    getResources().getDisplayMetrics().heightPixels*35/100);
                int target=keyboard ? Math.min(h,ui.dp(120)) : h;
                if(stage.getLayoutParams().height!=target) stage.setLayoutParams(new LinearLayout.LayoutParams(FULL,target));
            }
            v.setPadding(insets.getSystemWindowInsetLeft(),wide ? 0 : insets.getSystemWindowInsetTop(),
                         insets.getSystemWindowInsetRight(),wide ? 0 : insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        layoutMode();
        updateInfo();
        if(Build.VERSION.SDK_INT>=33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0,this::onBackPressed);
    }

    private void buildControls() {
        controls=ui.line(false);
        controls.setPadding(ui.dp(12),ui.dp(4),ui.dp(12),ui.dp(4));
        LinearLayout top=ui.line(true);
        title=ui.text("",19,WHITE,true);
        title.setPadding(ui.dp(4),0,0,0);
        top.addView(title,ui.stretch());
        star=ui.icon(R.drawable.star_outline,"Sevimli",v->favorite(current));
        top.addView(star,ui.dp(48),ui.dp(48));
        expand=ui.icon(R.drawable.expand,"To‘liq ekran",v->rotate());
        top.addView(expand,ui.dp(48),ui.dp(48));
        controls.addView(top,FULL,ui.dp(48));
        LinearLayout row=ui.line(true);
        quality=ui.pill(qualities[prefs.getInt("quality",1)],v->chooseQuality());
        quality.setPadding(0,0,0,0);
        row.addView(quality,new LinearLayout.LayoutParams(0,ui.dp(38),1));
        row.addView(ui.icon(android.R.drawable.ic_media_previous,"Oldingi kanal",v->browser.step(-1)),ui.dp(48),ui.dp(48));
        pause=ui.icon(android.R.drawable.ic_media_play,"Ijro",v->{
            if(paused) play(current); else if(playback!=null) playback.toggle();
            reveal();
        });
        pause.setBackground(ui.box(MINT,24));
        pause.setColorFilter(BG);
        row.addView(pause,ui.dp(48),ui.dp(48));
        row.addView(ui.icon(android.R.drawable.ic_media_next,"Keyingi kanal",v->browser.step(1)),ui.dp(48),ui.dp(48));
        source=ui.pill("",v->chooseSource());
        source.setPadding(0,0,0,0);
        row.addView(source,new LinearLayout.LayoutParams(0,ui.dp(38),1));
        controls.addView(row,FULL,ui.dp(50));
    }
    private void layoutMode() {
        wide=getResources().getConfiguration().orientation==Configuration.ORIENTATION_LANDSCAPE;
        if (controls.getParent()!=null) ((ViewGroup)controls.getParent()).removeView(controls);
        int h=Math.min(getResources().getDisplayMetrics().widthPixels*9/16,
            getResources().getDisplayMetrics().heightPixels*35/100);
        stage.setLayoutParams(new LinearLayout.LayoutParams(FULL,wide ? FULL : h));
        browser.panel.setVisibility(wide ? View.GONE : View.VISIBLE);
        if (wide) {
            browser.dismiss();
            controls.setBackgroundColor(0xcc090d13);
            stage.addView(controls,new FrameLayout.LayoutParams(FULL,WRAP,Gravity.BOTTOM));
        } else {
            controls.setBackgroundColor(BG);
            root.addView(controls,1,new LinearLayout.LayoutParams(FULL,WRAP));
        }
        if(Build.VERSION.SDK_INT>=30) {
            WindowInsetsController bars=getWindow().getInsetsController();
            if(bars!=null) {
                bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                if(wide) bars.hide(WindowInsets.Type.systemBars()); else bars.show(WindowInsets.Type.systemBars());
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(wide ?
                View.SYSTEM_UI_FLAG_FULLSCREEN|View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY : 0);
        }
        expand.setContentDescription(wide ? "Kichraytirish" : "To‘liq ekran");
        root.requestApplyInsets();
        reveal();
    }
    private void rotate() {
        setRequestedOrientation(wide ? ActivityInfo.SCREEN_ORIENTATION_PORTRAIT :
            ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
    }
    @Override public void onConfigurationChanged(Configuration cfg) {
        super.onConfigurationChanged(cfg);
        layoutMode();
    }
    @Override public void onBackPressed() {
        if(wide) rotate();
        else if(!browser.back()) moveTaskToBack(true);
    }

    private void chooseQuality() {
        new AlertDialog.Builder(this).setTitle("Video sifati")
            .setSingleChoiceItems(qualities,prefs.getInt("quality",1),(dialog,index)->{
                if(playback!=null) playback.quality(index);
                quality.setText(qualities[index]);
                dialog.dismiss();
                reveal();
            }).show();
    }
    private void chooseSource() {
        String[] choices=new String[current.urls.length];
        choices[0]="Asosiy manba";
        for(int i=1;i<choices.length;i++) choices[i]="Zaxira "+i;
        new AlertDialog.Builder(this).setTitle("Efir manbasi")
            .setSingleChoiceItems(choices,playback==null ? 0 : playback.source(),(d,index)->{
                if(playback!=null) playback.select(current,index);
                d.dismiss();
                reveal();
            }).show();
    }
    void favorite(Catalog.Channel item) {
        if(!favorites.add(item.id)) favorites.remove(item.id);
        prefs.edit().putStringSet("stars",new HashSet<>(favorites)).apply();
        updateInfo();
        browser.refresh();
        reveal();
    }
    void styleStar(ImageButton button,Catalog.Channel item) {
        boolean selected=favorites.contains(item.id);
        button.setImageResource(selected ? R.drawable.star_filled : R.drawable.star_outline);
        button.setColorFilter(selected ? 0xffffce68 : MUTED);
        button.setContentDescription(item.name+(selected ? " · sevimlilardan olish" : " · sevimlilarga qo‘shish"));
    }
    private void updateInfo() {
        title.setText(String.format(Locale.ROOT,"%02d   %s",current.number,current.name));
        styleStar(star,current);
        int index=playback==null ? 0 : playback.source();
        source.setText(current.urls.length>1 ? "Manba "+(index+1)+"/"+current.urls.length : "1 manba");
        source.setEnabled(current.urls.length>1);
        source.setTextColor(source.isEnabled() ? MINT : MUTED);
    }
    private void reveal() {
        controls.removeCallbacks(hide);
        controls.setVisibility(View.VISIBLE);
        badge.setVisibility(View.VISIBLE);
        if(wide && playing) controls.postDelayed(hide,3200);
    }
    private void status(String text,boolean error,boolean live) {
        playing=live;
        screen.setKeepScreenOn(live);
        message.setText(text);
        message.setVisibility(text.isEmpty() ? View.GONE : View.VISIBLE);
        retry.setVisibility(error ? View.VISIBLE : View.GONE);
        badge.setText(live ? "●  JONLI" : "MENING TV");
        badge.setTextColor(live ? MINT : WHITE);
        pause.setImageResource(live ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play);
        pause.setContentDescription(live ? "Pauza" : "Ijro");
        updateInfo();
        reveal();
    }
    void play(Catalog.Channel item) {
        current=item;
        paused=false;
        if(playback!=null) playback.select(item,prefs.getInt("source."+item.id,0));
        updateInfo();
        browser.notifyDataSetChanged();
    }
    @Override protected void onStart() {
        super.onStart();
        playback=new Playback(screen,prefs,this::status);
        if(paused) status("Pauza",false,false);
        else play(current);
    }
    @Override protected void onStop() {
        paused=paused || playback.paused();
        playback.release();
        playback=null;
        controls.removeCallbacks(hide);
        super.onStop();
    }
}
