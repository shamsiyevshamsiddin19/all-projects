package uz.meningtv.app;

import android.content.Context;
import org.json.*;
import java.io.*;
import java.util.*;

final class Catalog {
    static String key(String name) {
        return name.toLowerCase(Locale.ROOT).replaceAll("[‘’ʻʼ`'\\s-]","").replace("ё","е");
    }

    static class Channel {
        final String id, name, lang, country, category, search;
        final int number;
        final String[] urls;
        Channel(JSONObject j, int number) throws JSONException {
            this.number = number;
            id = j.getString("id");
            name = j.getString("name");
            country = j.getString("country");
            category = j.getString("category");
            lang = j.getString("lang");
            search = key(name);
            JSONArray list = j.getJSONArray("urls");
            urls = new String[list.length()];
            for (int i=0; i<urls.length; i++) urls[i] = list.getString(i);
        }
    }

    final List<Channel> all = new ArrayList<>();
    final Map<String,String> countries = new LinkedHashMap<>(), categories = new LinkedHashMap<>();

    Catalog(Context c) {
        try (InputStream input = c.getAssets().open("channels.json");
             Scanner s = new Scanner(input, "UTF-8").useDelimiter("\\A")) {
            JSONObject data = new JSONObject(s.next());
            JSONArray list = data.getJSONArray("channels");
            for (int i=0; i<list.length(); i++) all.add(new Channel(list.getJSONObject(i),i+1));
            groups(data.getJSONArray("countries"),countries);
            groups(data.getJSONArray("categories"),categories);
        } catch (IOException | JSONException e) {
            throw new IllegalStateException("Kanal ro‘yxati buzilgan", e);
        }
    }
    private void groups(JSONArray items, Map<String,String> names) throws JSONException {
        for (int i=0; i<items.length(); i++) {
            JSONObject g = items.getJSONObject(i);
            names.put(g.getString("code"),g.getString("title"));
        }
    }
}
