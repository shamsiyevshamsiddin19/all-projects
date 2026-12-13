package uz.wstore.yordamchi_app

import android.content.Context
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Ilova yopiq bo'lsa ham @HUMOcardbot dan kelgan yangi amallarni serverdan tekshiradi
 * va uslubdagi bildirishnoma chiqaradi (fon xizmati ichida ishlaydi).
 */
object FinanceWatcher {
    private const val PREFS = "yordamchi_prefs"
    private const val KEY_MAX = "fin_seen_max_native"
    private const val ORIGIN = "https://y.shamsiyev.uz"
    @Volatile private var busy = false

    private fun token(context: Context): String? {
        return try {
            val f = File(context.dataDir, "app_flutter/yordamchi/auth.json")
            if (!f.exists()) return null
            JSONObject(f.readText()).optString("token", "").trim().ifEmpty { null }
        } catch (_: Throwable) { null }
    }

    private fun money(n: Long): String {
        val s = Math.abs(n).toString().reversed().chunked(3).joinToString(" ").reversed()
        return "$s so'm"
    }

    fun check(context: Context) {
        if (busy) return
        val tok = token(context) ?: run { android.util.Log.i("YFin", "token yo'q"); return }
        busy = true
        Thread {
            try {
                var cursor = -1L
                var day = ""
                do {
                    val month = SimpleDateFormat("yyyy-MM", Locale.US).format(Date())
                    val wait = if (cursor >= 0) "&after_id=$cursor&day=$day" else ""
                    val conn = URL("$ORIGIN/api?action=finance_list&month=$month&limit=30$wait").openConnection() as HttpURLConnection
                    conn.connectTimeout = 10_000
                    conn.readTimeout = 30_000
                    conn.setRequestProperty("Authorization", "Bearer $tok")
                    conn.setRequestProperty("Cache-Control", "no-store")
                    android.util.Log.i("YFin", "http=" + conn.responseCode)
                    val json = try {
                        if (conn.responseCode != 200) return@Thread
                        JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
                    } finally { conn.disconnect() }
                    val summary = json.getJSONObject("summary")
                    cursor = summary.getLong("last_id")
                    day = summary.getString("today_date")
                    json.optJSONObject("summary")?.let { TodayWidget.updateFinance(context, it, tok) }
                    val items = json.optJSONArray("items") ?: return@Thread
                    android.util.Log.i("YFin", "items=" + items.length())
                    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    var maxId = 0L
                    for (i in 0 until items.length()) maxId = maxOf(maxId, items.getJSONObject(i).optLong("id"))
                    if (!prefs.contains(KEY_MAX)) {
                        prefs.edit().putLong(KEY_MAX, maxId).apply()
                        continue
                    }
                    val seen = prefs.getLong(KEY_MAX, 0L)
                    val fresh = (0 until items.length()).map { items.getJSONObject(it) }
                        .filter { it.optLong("id") > seen && it.optString("source") == "humo" }
                        .sortedBy { it.optLong("id") }
                        .takeLast(5)
                    for (it in fresh) {
                        val income = it.optString("kind") == "income"
                        val what = listOf(it.optString("note"), it.optString("merchant"), it.optString("category"))
                            .firstOrNull { s -> s.isNotBlank() } ?: ""
                        val bal = if (it.has("balance_after") && !it.isNull("balance_after"))
                            "Qoldiq: " + money(it.optLong("balance_after")) else ""
                        val title = (if (income) "Kirim +" else "Chiqim −") + money(it.optLong("amount"))
                        val id = 800_000_000 + (it.optLong("id") % 100_000_000L).toInt()
                        if (ReminderReceiver.markFired(context, id)) {
                            ReminderReceiver.showAppNotification(
                                context, id, title, listOf(what, bal).filter { s -> s.isNotBlank() }.joinToString(" · "),
                                "finance", "Hisob-kitob", "#f59e0b", false, "wallet"
                            )
                        }
                    }
                    if (maxId > seen) prefs.edit().putLong(KEY_MAX, maxId).apply()
                } while (KeepAliveService.running && token(context) == tok)
            } catch (_: Throwable) {
            } finally {
                busy = false
            }
        }.start()
    }
}
