package uz.meningtv.app;

import android.graphics.drawable.ColorDrawable;
import android.text.*;
import android.view.*;
import android.view.inputmethod.*;
import android.widget.*;
import java.util.*;
import static uz.meningtv.app.Ui.*;

final class ChannelBrowser extends BaseAdapter {
    final LinearLayout panel;
    final MainActivity owner;
    private final Ui ui;
    private final Catalog catalog;
    private final List<Catalog.Channel> visible = new ArrayList<>();
    private final ListView list;
    private final TextView[] tabs = new TextView[5];
    private final TextView count, empty;
    private final EditText search;
    private final HorizontalScrollView scroll;
    private int tab;
    private String group;

    ChannelBrowser(MainActivity owner, Ui ui, Catalog catalog) {
        this.owner=owner;
        this.ui=ui;
        this.catalog=catalog;
        panel=ui.line(false);
        scroll=new HorizontalScrollView(owner);
        scroll.setHorizontalScrollBarEnabled(false);
        LinearLayout strip=ui.line(true);
        strip.setPadding(ui.dp(14),0,ui.dp(8),0);
        scroll.addView(strip,WRAP,FULL);
        String[] labels={"O‘zbek","Ruscha","Davlatlar","Toifalar","★ Sevimli"};
        for(int i=0;i<labels.length;i++) {
            int pos=i;
            TextView t=tabs[i]=ui.pill(labels[i],v -> change(pos,null));
            LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(WRAP,ui.dp(38));
            p.rightMargin=ui.dp(6);
            strip.addView(t,p);
        }
        panel.addView(scroll,FULL,ui.dp(58));
        LinearLayout bar=ui.line(true);
        bar.setPadding(ui.dp(16),0,ui.dp(16),0);
        search=new EditText(owner);
        search.setTextColor(WHITE);
        search.setHintTextColor(MUTED);
        search.setTextSize(15);
        search.setBackground(ui.box(PANEL,12));
        search.setSingleLine(true);
        search.setPadding(ui.dp(12),0,ui.dp(8),0);
        search.setImeOptions(EditorInfo.IME_ACTION_SEARCH);
        search.setOnEditorActionListener((v,id,e) -> { dismiss(); return true; });
        bar.addView(search,ui.stretch());
        count=ui.text("",13,MUTED,true);
        count.setPadding(ui.dp(12),0,0,0);
        count.setOnClickListener(v -> { if(group!=null) change(tab,null); });
        bar.addView(count,WRAP,FULL);
        panel.addView(bar,FULL,ui.dp(44));
        empty=ui.text("",15,MUTED,false);
        empty.setGravity(Gravity.CENTER);
        panel.addView(empty,FULL,ui.dp(82));
        list=new ListView(owner);
        list.setDivider(new ColorDrawable(0xff1b232d));
        list.setDividerHeight(1);
        list.setPadding(0,ui.dp(8),0,ui.dp(10));
        list.setClipToPadding(false);
        list.setAdapter(this);
        list.setOnItemClickListener((p,v,i,id) -> { dismiss(); owner.play(visible.get(i)); });
        panel.addView(list,new LinearLayout.LayoutParams(FULL,0,1));
        search.addTextChangedListener(new TextWatcher(){
            public void beforeTextChanged(CharSequence s,int start,int n,int after){}
            public void onTextChanged(CharSequence s,int start,int before,int n){}
            public void afterTextChanged(Editable s) { refresh(); list.setSelection(0); }
        });
        change(owner.current.lang.equals("ru") ? 1 : 0,null);
        list.setSelection(Math.max(0,visible.indexOf(owner.current)-1));
    }

    void dismiss() {
        owner.getSystemService(InputMethodManager.class).hideSoftInputFromWindow(search.getWindowToken(),0);
        search.clearFocus();
    }
    boolean back() {
        if (search.length()>0) { search.setText(""); dismiss(); return true; }
        if (group!=null) { change(tab,null); return true; }
        return false;
    }
    private void change(int pos,String selection) {
        dismiss();
        if ((pos==2 || pos==3) && selection==null) {
            Map<String,String> names=pos==2 ? catalog.countries : catalog.categories;
            String[] codes=names.keySet().toArray(new String[0]);
            String[] options=new String[codes.length];
            for(int i=0;i<codes.length;i++){
                int n=0;
                for(Catalog.Channel c:catalog.all) if(codes[i].equals(pos==2 ? c.country : c.category)) n++;
                options[i]=names.get(codes[i])+"   ·   "+n;
            }
            new android.app.AlertDialog.Builder(owner).setTitle(pos==2 ? "Davlatlar" : "Toifalar")
                .setItems(options,(d,i)->change(pos,codes[i])).show();
            return;
        }
        group=selection;
        tab=pos;
        for (int i=0;i<tabs.length;i++) {
            tabs[i].setBackground(ui.box(i==tab ? MINT : PANEL,22));
            tabs[i].setTextColor(i==tab ? BG : WHITE);
        }
        search.setHint(group==null ? "Kanal nomi yoki raqami" :
            (tab==2 ? catalog.countries : catalog.categories).get(group)+" · qidirish");
        search.setText("");
        scroll.post(() -> scroll.smoothScrollTo(tabs[tab].getLeft()-ui.dp(20),0));
    }

    void refresh() {
        String q=Catalog.key(search.getText().toString());
        visible.clear();
        for (Catalog.Channel c:catalog.all) {
            boolean ok=switch(tab) {
                case 0 -> c.lang.equals("uz");
                case 1 -> c.lang.equals("ru");
                case 2 -> c.country.equals(group);
                case 3 -> c.category.equals(group);
                default -> owner.favorites.contains(c.id);
            };
            if (ok && (q.isEmpty() || c.search.contains(q) || String.valueOf(c.number).equals(q))) visible.add(c);
        }
        empty.setText(tab==4 && q.isEmpty() ? "★ orqali kanalni sevimlilarga qo‘shing" : "Kanal topilmadi");
        empty.setVisibility(visible.isEmpty() ? View.VISIBLE : View.GONE);
        count.setText((group==null ? "" : "‹  ")+visible.size()+" kanal");
        notifyDataSetChanged();
    }
    void step(int delta) {
        List<Catalog.Channel> pool=visible.isEmpty() ? catalog.all : visible;
        int i=pool.indexOf(owner.current);
        if (i<0) i=delta>0 ? -1 : 0;
        int next=Math.floorMod(i+delta,pool.size());
        owner.play(pool.get(next));
        if(pool==visible) list.smoothScrollToPosition(next);
    }
    public int getCount(){return visible.size();}
    public Catalog.Channel getItem(int pos){return visible.get(pos);}
    public long getItemId(int pos){return getItem(pos).number;}
    public View getView(int pos,View reused,ViewGroup parent) {
        LinearLayout row=(LinearLayout)reused;
        if(row==null) {
            row=ui.line(true);
            row.setPadding(ui.dp(16),0,ui.dp(12),0);
            row.setLayoutParams(new AbsListView.LayoutParams(FULL,ui.dp(68)));
            TextView n=ui.text("",14,MUTED,true);
            n.setGravity(Gravity.CENTER);
            row.addView(n,ui.dp(42),ui.dp(40));
            LinearLayout body=ui.line(false);
            body.setPadding(ui.dp(13),0,ui.dp(6),0);
            body.addView(ui.text("",16,WHITE,true));
            body.addView(ui.text("",12,MUTED,false));
            row.addView(body,ui.stretch());
            ImageButton star=ui.icon(android.R.drawable.btn_star_big_off,"Sevimlilar",null);
            star.setFocusable(false);
            row.addView(star,ui.dp(48),ui.dp(48));
        }
        Catalog.Channel c=getItem(pos);
        boolean active=c==owner.current;
        row.setBackgroundColor(active ? ACTIVE : BG);
        TextView n=(TextView)row.getChildAt(0);
        n.setText(String.format(Locale.ROOT,"%02d",c.number));
        n.setTextColor(active ? BG : MUTED);
        n.setBackground(ui.box(active ? MINT : PANEL,12));
        LinearLayout body=(LinearLayout)row.getChildAt(1);
        TextView name=(TextView)body.getChildAt(0);
        name.setText(c.name);
        name.setTextColor(active ? MINT : WHITE);
        ((TextView)body.getChildAt(1)).setText(catalog.categories.get(c.category)+"  ·  "+catalog.countries.get(c.country));
        ImageButton star=(ImageButton)row.getChildAt(2);
        owner.styleStar(star,c);
        star.setOnClickListener(v->owner.favorite(c));
        return row;
    }
}
