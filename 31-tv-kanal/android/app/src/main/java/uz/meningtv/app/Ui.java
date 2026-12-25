package uz.meningtv.app;

import android.content.Context;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.text.TextUtils;
import android.view.*;
import android.widget.*;

final class Ui {
    static final int BG=0xff090d13, PANEL=0xff171e27, WHITE=0xfff2f7fa, MINT=0xff7be4c3,
            MUTED=0xffa4b1bf, ACTIVE=0xff132e2c, FULL=-1, WRAP=-2;
    final Context context;
    Ui(Context c) { context=c; }
    int dp(int n) { return Math.round(n*context.getResources().getDisplayMetrics().density); }
    LinearLayout line(boolean horizontal) {
        LinearLayout v = new LinearLayout(context);
        v.setOrientation(horizontal ? LinearLayout.HORIZONTAL : LinearLayout.VERTICAL);
        v.setGravity(Gravity.CENTER_VERTICAL);
        return v;
    }
    LinearLayout.LayoutParams stretch() { return new LinearLayout.LayoutParams(0,FULL,1); }
    GradientDrawable box(int color, int radius) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(dp(radius));
        return drawable;
    }
    TextView text(String label, int size, int color, boolean bold) {
        TextView t = new TextView(context);
        t.setText(label);
        t.setSingleLine(true);
        t.setEllipsize(TextUtils.TruncateAt.END);
        t.setTextSize(size);
        t.setTextColor(color);
        t.setGravity(Gravity.CENTER_VERTICAL);
        if (bold) t.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));
        return t;
    }
    TextView pill(String label, View.OnClickListener click) {
        TextView b = text(label,14,WHITE,true);
        b.setPadding(dp(13),0,dp(13),0);
        b.setGravity(Gravity.CENTER);
        b.setBackground(box(PANEL,24));
        b.setOnClickListener(click);
        return b;
    }
    ImageButton icon(int resource, String desc, View.OnClickListener click) {
        ImageButton b = new ImageButton(context);
        b.setImageResource(resource);
        b.setContentDescription(desc);
        b.setColorFilter(WHITE);
        b.setScaleType(ImageView.ScaleType.FIT_CENTER);
        b.setPadding(dp(11),dp(11),dp(11),dp(11));
        b.setBackgroundResource(android.R.drawable.list_selector_background);
        b.setOnClickListener(click);
        return b;
    }
}
