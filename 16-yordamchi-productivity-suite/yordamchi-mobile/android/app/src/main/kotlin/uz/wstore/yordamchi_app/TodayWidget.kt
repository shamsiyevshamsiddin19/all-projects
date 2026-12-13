package uz.wstore.yordamchi_app

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.os.Build
import android.view.View
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.math.RoundingMode
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt

/**
 * Bosh ekran vidjeti. Kun BO'LIMLARI (vaqt oralig'i + vazifalar) bo'yicha ishlaydi:
 * oldingi / hozirgi (soatga qarab) / keyingi bo'lim. Hozirgi bo'limni bossangiz uning
 * vazifalari ochiladi va ilovaga kirmasdan belgilanadi.
 */
class TodayWidget : AppWidgetProvider() {

    override fun onUpdate(context: Context, mgr: AppWidgetManager, ids: IntArray) {
        onWidgetThread(context) { app ->
            renderAll(app)
            refreshAsync(app)
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        when (intent.action) {
            ACTION_OPEN -> onWidgetThread(context) { app ->
                val prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                val key = intent.getStringExtra("key").orEmpty()
                val sections = load(app)
                val index = (0 until sections.length()).firstOrNull {
                    secKey(sections.getJSONObject(it)) == key
                }
                if (key.isEmpty() || index == Math.round(prefs.getFloat(KEY_POS, -1f))) {
                    prefs.edit().putString(KEY_OPEN, key).apply()
                    renderAll(app)
                } else if (index != null) {
                    animateTo(app, index)
                }
            }
            ACTION_TICK -> onWidgetThread(context) { app ->
                app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                    .putBoolean(KEY_RECENTER, true).apply()
                renderAll(app)
            }
            ACTION_REFRESH, Intent.ACTION_DATE_CHANGED, Intent.ACTION_TIME_CHANGED,
            Intent.ACTION_TIMEZONE_CHANGED -> refreshAsync(context)
            ACTION_TOGGLE -> {
                val plan = intent.getLongExtra("plan", 0L)
                val index = intent.getIntExtra("index", -1)
                if (plan > 0 && index >= 0) onWidgetThread(context) { app ->
                    toggleTask(app, plan, index)
                }
            }
        }
    }

    private fun onWidgetThread(context: Context, action: (Context) -> Unit) {
        val app = context.applicationContext
        val result = goAsync()
        // Broadcastni faqat lokal ish uchun ushlab turamiz. Tarmoq boshqa navbatda.
        val finished = java.util.concurrent.atomic.AtomicBoolean()
        val finish = Runnable { if (finished.compareAndSet(false, true)) result.finish() }
        mainHandler.postDelayed(finish, 5_000)
        widgetThread.execute {
            try {
                action(app)
            } catch (error: Exception) {
                android.util.Log.w("TodayWidget", "Widget update failed", error)
            } finally {
                mainHandler.removeCallbacks(finish)
                finish.run()
            }
        }
    }

    companion object {
        const val ACTION_REFRESH = "uz.wstore.yordamchi_app.WIDGET_REFRESH"
        const val ACTION_OPEN = "uz.wstore.yordamchi_app.WIDGET_OPEN"
        const val ACTION_TICK = "uz.wstore.yordamchi_app.WIDGET_TICK"
        const val ACTION_STEP = "uz.wstore.yordamchi_app.WIDGET_STEP"

        /** Animatsiya holati — diskka yozilmaydi, shuning uchun kadrlar tez chiqadi. */
        @Volatile var animPos = Float.NaN
        @Volatile var animBase = -1
        const val ACTION_TOGGLE = "uz.wstore.yordamchi_app.WIDGET_TOGGLE"
        private const val PREFS = "yordamchi_prefs"
        private const val KEY = "widget_sections_v2"
        private const val KEY_OPEN = "widget_open_key"
        private const val KEY_SIG = "widget_sig2"
        private const val KEY_WAS_OPEN = "widget_was_open"
        private const val KEY_RECENTER = "widget_recenter"
        private val renderedHashes = mutableMapOf<Int, String>()
        private const val KEY_SHOWN = "widget_cshownb"
        private const val KEY_BASE = "widget_cbase"
        private const val KEY_POS = "widget_cpos"
        private const val KEY_POS_AT = "widget_cpos_at"
        private const val KEY_INC = "widget_inc"
        private const val KEY_EXP = "widget_exp"
        private const val KEY_BALANCE = "widget_balance"
        private const val KEY_BALANCE_OWNER = "widget_balance_owner"
        private const val KEY_WEATHER = "widget_tashkent_weather"
        private const val KEY_WEATHER_CHECKED_AT = "widget_weather_checked_at"
        private const val WEATHER_URL = "https://api.open-meteo.com/v1/forecast?latitude=41.3111&longitude=69.2797&current=temperature_2m,weather_code,is_day"
        private const val ORIGIN = "https://y.shamsiyev.uz"

        private val MONTHS = arrayOf("yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr")
        private val DAYS = arrayOf("Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba")

        private fun flags(mutable: Boolean): Int {
            var f = PendingIntent.FLAG_UPDATE_CURRENT
            if (Build.VERSION.SDK_INT >= 23) f = f or (if (mutable && Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else PendingIntent.FLAG_IMMUTABLE)
            return f
        }

        private fun money(n: Long): String = Math.abs(n).toString().reversed().chunked(3).joinToString(" ").reversed()
        private fun balanceMoney(n: Long): String = (if (n < 0) "−" else "") + money(n).replace(' ', '\u00A0')
        private fun balanceThousands(amount: String, whole: Boolean = false): String {
            val value = amount.replace("\u00A0", "").replace('−', '-').toBigDecimalOrNull()
                ?.movePointLeft(3) ?: return "—"
            val formatted = if (whole) value.setScale(0, RoundingMode.DOWN) else value.stripTrailingZeros()
            return formatted.toPlainString().replace('.', ',').replace('-', '−')
        }
        private fun balanceOwner(token: String): String =
            android.util.Base64.encodeToString(MessageDigest.getInstance("SHA-256").digest(token.toByteArray()), android.util.Base64.NO_WRAP)
        private fun secKey(o: JSONObject) = "${o.optLong("p")}:${o.optInt("o")}"
        private fun startOf(o: JSONObject): String = o.optString("time").substringBefore("-").trim()
        private fun label(o: JSONObject): String { val t = startOf(o); return if (t.isNotEmpty()) "$t  ${o.optString("name")}" else o.optString("name") }
        private fun counts(o: JSONObject): String {
            val ts = o.optJSONArray("tasks") ?: return ""
            var d = 0
            for (k in 0 until ts.length()) if (ts.getJSONObject(k).optInt("s") == 1) d++
            return "$d/${ts.length()}"
        }

        fun load(context: Context): JSONArray = try {
            JSONArray(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]"))
        } catch (_: Throwable) { JSONArray() }

        /** Hozirgi bo'lim: soat oralig'iga tushgan; bo'lmasa keyingisi; bo'lmasa oxirgisi. */
        fun currentIndex(a: JSONArray): Int {
            if (a.length() == 0) return -1
            val cal = Calendar.getInstance()
            val now = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
            for (i in 0 until a.length()) {
                val o = a.getJSONObject(i); val st = o.optInt("st", -1); val en = o.optInt("en", -1)
                if (st >= 0 && now >= st && now < (if (en >= 0) en else st + 60)) return i
            }
            for (i in 0 until a.length()) if (a.getJSONObject(i).optInt("st", -1) > now) return i
            for (i in 0 until a.length()) {
                val o = a.getJSONObject(i)
                if (o.optInt("st", -1) < 0) { val ts = o.optJSONArray("tasks"); if (ts != null) for (k in 0 until ts.length()) if (ts.getJSONObject(k).optInt("s") != 1) return i }
            }
            return a.length() - 1
        }

        fun openSection(context: Context, a: JSONArray): JSONObject? {
            val key = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_OPEN, "") ?: ""
            if (key.isEmpty()) return null
            for (i in 0 until a.length()) if (secKey(a.getJSONObject(i)) == key) return a.getJSONObject(i)
            return null
        }

        fun render(context: Context, mgr: AppWidgetManager, id: Int) {
            val rv = RemoteViews(context.packageName, R.layout.widget_today)
            val cal = Calendar.getInstance()
            rv.setTextViewText(R.id.w_date, "${cal.get(Calendar.DAY_OF_MONTH)}-${MONTHS[cal.get(Calendar.MONTH)]}, ${DAYS[cal.get(Calendar.DAY_OF_WEEK) - 1]}")
            val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val owner = token(context)?.let(::balanceOwner)
            val ownFinance = owner != null && owner == prefs.getString(KEY_BALANCE_OWNER, null)
            val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
                timeZone = java.util.TimeZone.getTimeZone("Asia/Tashkent")
            }.format(Date())
            val current = ownFinance && prefs.getString("widget_fin_day", null) == today
            rv.setTextViewText(R.id.w_income, if (current) "+" + money(prefs.getLong(KEY_INC, 0)) else "—")
            rv.setTextViewText(R.id.w_expense, if (current) "−" + money(prefs.getLong(KEY_EXP, 0)) else "—")
            val balance = if (ownFinance) {
                prefs.getString(KEY_BALANCE, null)
                    // Old launcher snapshots stored the labels along with the amounts.
                    ?.replace("Karta ", "")?.replace("Naqd ", "")?.replace("Jami ", "")
                    ?.replace(" + ", "+")?.replace(" = ", "=")
            } else null
            val weather = prefs.getString(KEY_WEATHER, "🌡️ —")
            val amounts = balance?.split('+', '=')
            val compactBalance = if (amounts?.size == 3) {
                val (card, cash, total) = amounts
                "${balanceThousands(card, whole = true)}+${balanceThousands(cash, whole = true)}=${balanceThousands(total)}"
            } else "—+—=—"
            rv.setTextViewText(R.id.w_balance, compactBalance)
            rv.setContentDescription(R.id.w_balance, "Karta + naqd = jami, ${balance ?: "—"}")
            rv.setTextViewText(R.id.w_weather, weather)
            rv.setContentDescription(R.id.w_weather, "Toshkent ob-havosi, $weather")

            val secs = load(context)
            val ci = currentIndex(secs)
            val cur = if (ci >= 0) secs.getJSONObject(ci) else null
            val sig = if (cur != null) secKey(cur) else "none"
            val oldSig = prefs.getString(KEY_SIG, "") ?: ""
            val open = openSection(context, secs)
            val expanded = open != null
            // Hozirgi (real vaqtdagi) bo'lim doim o'rtada: o'zgarganda, ro'yxat yopilganda yoki har daqiqalik tikda qaytamiz.
            val wasExpanded = prefs.getBoolean(KEY_WAS_OPEN, false)
            val recenter = prefs.getBoolean(KEY_RECENTER, false)
            // Ma'lumot o'zgargandagina adapterni yangilaymiz — aks holda bosganda vidjet "silkinadi".
            var pos = prefs.getFloat(KEY_POS, ci.toFloat())
            val idle = System.currentTimeMillis() - prefs.getLong(KEY_POS_AT, 0) > 20_000
            if (ci >= 0 && (sig != oldSig || wasExpanded || (recenter && idle) || pos < 0f || pos > secs.length() - 1f)) { pos = ci.toFloat(); prefs.edit().putFloat(KEY_POS, pos).apply() }
            if (!expanded) bindRows(context, rv, secs, ci, pos)
            val hash = secs.toString().hashCode().toString() + ":" + ci + ":" + (prefs.getString(KEY_OPEN, "") ?: "")
            val dataChanged = hash != renderedHashes[id]
            prefs.edit().putString(KEY_SIG, sig).putBoolean(KEY_WAS_OPEN, expanded).apply()

            rv.setViewVisibility(R.id.w_wrap, if (expanded) View.GONE else View.VISIBLE)
            rv.setViewVisibility(R.id.w_fin, if (expanded) View.GONE else View.VISIBLE)
            rv.setViewVisibility(R.id.w_balance, if (expanded) View.GONE else View.VISIBLE)
            rv.setViewVisibility(R.id.w_list, if (expanded) View.VISIBLE else View.GONE)
            if (expanded) rv.setTextViewText(R.id.w_date, "‹  " + open!!.optString("name") + "  " + counts(open))

            fun svc(mode: String, req: Int) = Intent(context, TodayWidgetService::class.java).apply {
                putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
                putExtra("mode", mode)
                data = android.net.Uri.parse("yordamchi://widget/$id/$mode")
            }
            rv.setRemoteAdapter(R.id.w_list, svc("tasks", 0))
            rv.setPendingIntentTemplate(R.id.w_list, PendingIntent.getBroadcast(context, 4, Intent(context, TodayWidget::class.java).setAction(ACTION_TOGGLE), flags(true)))
            val head = if (expanded)
                PendingIntent.getBroadcast(context, 5, Intent(context, TodayWidget::class.java).setAction(ACTION_OPEN).putExtra("key", "").setData(android.net.Uri.parse("yordamchi://close")), flags(false))
            else openApp(context)
            rv.setOnClickPendingIntent(R.id.w_head, head)
            // Soatning o'zi — "Kun vaqtlari" sahifasi (quyosh va namoz vaqtlari).
            // Ro'yxat ochiq turganda sarlavha uni YOPADI, shuning uchun u holda
            // soatning alohida bosilishi bekor qilinadi.
            rv.setOnClickPendingIntent(R.id.w_time, if (expanded) null else openApp(context, "vaqtlar"))
            rv.setOnClickPendingIntent(R.id.w_more, openApp(context, "wheel"))
            rv.setImageViewBitmap(R.id.w_ring, ringBitmap(context, secs))
            rv.setOnClickPendingIntent(R.id.w_ring, openApp(context, "profile"))
            val oa = openApp(context)
            rv.setOnClickPendingIntent(R.id.w_income, oa)
            rv.setOnClickPendingIntent(R.id.w_expense, oa)
            rv.setOnClickPendingIntent(R.id.w_balance, oa)
            mgr.updateAppWidget(id, rv)
            if (expanded && dataChanged) mgr.notifyAppWidgetViewDataChanged(id, R.id.w_list)
            renderedHashes[id] = if (expanded) hash else ""
        }

        /**
         * Soat yonidagi kichkina halqa: kun bo'yicha barcha vazifalar.
         * Ko'k — bajarilgan, qizil — vaqti o'tib bajarilmagan, qora — qolgani.
         * Halqaning ichki va tashqi chekkasi oq chiziq bilan ajratilgan.
         */
        private fun ringBitmap(context: Context, secs: JSONArray): Bitmap {
            val cal = Calendar.getInstance()
            val nowMin = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
            var done = 0; var late = 0; var all = 0
            for (i in 0 until secs.length()) {
                val o = secs.getJSONObject(i)
                val en = o.optInt("en", -1)
                val past = en in 0..nowMin
                val ts = o.optJSONArray("tasks") ?: continue
                for (k in 0 until ts.length()) {
                    all++
                    if (ts.getJSONObject(k).optInt("s") == 1) done++ else if (past) late++
                }
            }
            val dens = context.resources.displayMetrics.density
            val size = Math.max(48, (30f * dens).toInt())
            val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            val cv = Canvas(bmp)
            val line = Math.max(1f, dens * 0.7f)
            val stroke = size * 0.30f
            val cr = (size - stroke) / 2f - line           // halqa markaziy radiusi
            val box = RectF(size / 2f - cr, size / 2f - cr, size / 2f + cr, size / 2f + cr)
            val p = Paint(Paint.ANTI_ALIAS_FLAG)
            p.style = Paint.Style.STROKE
            p.strokeWidth = stroke
            p.color = Color.BLACK                           // qolgan joyi qop-qora
            cv.drawArc(box, 0f, 360f, false, p)
            if (all > 0) {
                var start = -90f
                val dw = 360f * done / all
                val lw = 360f * late / all
                if (dw > 0f) { p.color = Color.parseColor("#4D49F8"); cv.drawArc(box, start, dw, false, p); start += dw }
                if (lw > 0f) { p.color = Color.parseColor("#EF4444"); cv.drawArc(box, start, lw, false, p) }
            }
            p.color = Color.WHITE                           // ichki va tashqi chekka
            p.strokeWidth = line
            cv.drawCircle(size / 2f, size / 2f, cr + stroke / 2f, p)
            cv.drawCircle(size / 2f, size / 2f, cr - stroke / 2f, p)
            return bmp
        }

        private val ROWS = intArrayOf(R.id.wr0_root, R.id.wr1_root, R.id.wr2_root, R.id.wr3_root, R.id.wr4_root)
        private val MARKS = intArrayOf(R.id.wr0_mark, R.id.wr1_mark, R.id.wr2_mark, R.id.wr3_mark, R.id.wr4_mark)
        private val TIMES = intArrayOf(R.id.wr0_time, R.id.wr1_time, R.id.wr2_time, R.id.wr3_time, R.id.wr4_time)
        private val NAMES = intArrayOf(R.id.wr0_name, R.id.wr1_name, R.id.wr2_name, R.id.wr3_name, R.id.wr4_name)
        private val CNTS = intArrayOf(R.id.wr0_cnt, R.id.wr1_cnt, R.id.wr2_cnt, R.id.wr3_cnt, R.id.wr4_cnt)

        /**
         * 5 ta qotirilgan qator: o'rtadagisi katta, uzoqdagilari kichik va xira.
         * Ro'yxat emas — surilmaydi, joyidan qimirlamaydi.
         * `sizesOnly` bo'lsa faqat o'lcham va rang yoziladi (animatsiya kadri uchun).
         */
        fun bindRows(context: Context, rv: RemoteViews, secs: JSONArray, ci: Int, pos: Float, sizesOnly: Boolean = false) {
            val c = Math.round(pos)
            val hint = context.getColor(R.color.w_hint) and 0x00FFFFFF
            val fg = context.getColor(R.color.w_fg) and 0x00FFFFFF
            val dens = context.resources.displayMetrics.density
            for (s in -2..2) {
                val r = s + 2
                val idx = c + s
                val o = if (idx in 0 until secs.length()) secs.optJSONObject(idx) else null
                if (o == null) {
                    // Kadr paytida ko'rinishga tegmaymiz (u butun daraxtni qayta o'lchaydi) — matnni bo'shatamiz.
                    if (sizesOnly) {
                        rv.setTextViewText(MARKS[r], ""); rv.setTextViewText(TIMES[r], "")
                        rv.setTextViewText(NAMES[r], ""); rv.setTextViewText(CNTS[r], "")
                    } else {
                        rv.setViewVisibility(ROWS[r], View.INVISIBLE)
                        rv.setOnClickPendingIntent(ROWS[r], null)
                    }
                    continue
                }
                // Perspektiva: markazdan har qadam uzoqlashganda o'lcham 0.69, ko'rinish 0.40 marta kamayadi.
                // 18 -> 12.4 -> 8.6 sp, 100% -> 40% -> 16%. Nisbat har qadamda bir xil.
                val d = Math.min(Math.abs(idx - pos), 2.5f)
                val sz = (18.0 * Math.pow(0.69, d.toDouble())).toFloat()
                val a = (255.0 * Math.pow(0.40, d.toDouble())).toInt().coerceIn(24, 255)
                val ts = o.optJSONArray("tasks")
                var done = 0
                if (ts != null) for (k in 0 until ts.length()) if (ts.getJSONObject(k).optInt("s") == 1) done++
                // Uchinchi belgi — ikki chetdan ichkariga kirish. Faqat birinchi qadamda:
                // undan narigilari bir xil chekinishda qoladi (d birga cheklanadi).
                val insetD = Math.min(d, 1f).toDouble()
                val inset = (dens * 26f * (1f - Math.pow(0.69, insetD).toFloat())).toInt()
                rv.setViewPadding(ROWS[r], inset, 0, inset, 0)
                rv.setFloat(NAMES[r], "setTextSize", sz)
                rv.setFloat(TIMES[r], "setTextSize", Math.max(8f, sz * 0.72f))
                rv.setTextColor(NAMES[r], (a shl 24) or fg)
                rv.setTextColor(TIMES[r], (a shl 24) or hint)
                rv.setTextViewText(MARKS[r], if (s == 0) "▶" else "")
                rv.setTextViewText(TIMES[r], startOf(o))
                rv.setTextViewText(NAMES[r], o.optString("name"))
                rv.setTextViewText(CNTS[r], if (s == 0) "$done/${ts?.length() ?: 0}" else "")
                if (sizesOnly) continue
                rv.setViewVisibility(ROWS[r], View.VISIBLE)
                // O'rtadagi — vazifalarni ochadi; chetdagilar — g'ildirakni o'sha qatorga suradi.
                val pi = if (s == 0)
                    PendingIntent.getBroadcast(context, 20, Intent(context, TodayWidget::class.java).setAction(ACTION_OPEN)
                        .setData(android.net.Uri.parse("yordamchi://open")).putExtra("key", secKey(o)), flags(false))
                else
                    PendingIntent.getBroadcast(context, 21 + r, Intent(context, TodayWidget::class.java).setAction(ACTION_OPEN)
                        .setData(android.net.Uri.parse("yordamchi://row/$s")).putExtra("key", secKey(o)), flags(false))
                rv.setOnClickPendingIntent(ROWS[r], pi)
            }
        }

        /**
         * Bosilgan qatorga siljish: kelayotgani kattalashadi, ketayotgani kichrayadi.
         * Har kadrda faqat 5 qatorning matni va o'lchami yangilanadi (partiallyUpdateAppWidget) —
         * diskka yozish ham, butun vidjetni qayta qurish ham yo'q, shuning uchun qotmaydi.
         */
        fun animateTo(context: Context, to: Int) {
            val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val secs = load(context)
            val ci = currentIndex(secs)
            val from = prefs.getFloat(KEY_POS, ci.toFloat())
            if (from == to.toFloat()) return
            val mgr = AppWidgetManager.getInstance(context)
            val ids = mgr.getAppWidgetIds(ComponentName(context, TodayWidget::class.java))
            val frames = 7
            for (f in 1 until frames) {
                val t = f / frames.toFloat()
                val p = from + (to - from) * (t * t * (3 - 2 * t))
                val rv = RemoteViews(context.packageName, R.layout.widget_today)
                bindRows(context, rv, secs, ci, p, sizesOnly = true)
                for (id in ids) mgr.partiallyUpdateAppWidget(id, rv)
                Thread.sleep(40)
            }
            prefs.edit().putFloat(KEY_POS, to.toFloat())
                .putLong(KEY_POS_AT, System.currentTimeMillis()).apply()
            renderAll(context)
        }

        /** Hozirgi bo'lim vaqt o'tishi bilan almashadi: eng yaqin chegarada (yoki 10 daqiqada) qayta chizamiz. */
        private fun scheduleTick(context: Context, secs: JSONArray) {
            try {
                val cal = Calendar.getInstance()
                val now = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
                var nextMin = now + 1
                for (i in 0 until secs.length()) {
                    val o = secs.getJSONObject(i)
                    for (b in intArrayOf(o.optInt("st", -1), o.optInt("en", -1))) if (b > now && b < nextMin) nextMin = b
                }
                val at = System.currentTimeMillis() + (nextMin - now) * 60_000L - cal.get(Calendar.SECOND) * 1000L + 500
                val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
                val pi = PendingIntent.getBroadcast(context, 6, Intent(context, TodayWidget::class.java).setAction(ACTION_TICK), flags(false))
                if (Build.VERSION.SDK_INT >= 23) am.setAndAllowWhileIdle(AlarmManager.RTC, at, pi) else am.set(AlarmManager.RTC, at, pi)
            } catch (_: Throwable) {}
        }

        private fun openApp(context: Context, route: String? = null): PendingIntent {
            val i = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: Intent()
            if (route != null) i.putExtra("route", route)
            // Har bir marshrutga alohida request code: aks holda PendingIntent
            // qayta ishlatilib, ikkala tugma ham bitta marshrutni ochadi.
            val rc = when (route) { null -> 1; "wheel" -> 8; "profile" -> 9; "vaqtlar" -> 10; else -> 11 }
            return PendingIntent.getActivity(context, rc, i, flags(false))
        }

        fun renderAll(context: Context) {
            val mgr = AppWidgetManager.getInstance(context)
            val ids = mgr.getAppWidgetIds(ComponentName(context, TodayWidget::class.java))
            renderedHashes.keys.retainAll(ids.toSet())
            if (ids.isEmpty()) return
            for (id in ids) render(context, mgr, id)
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putBoolean(KEY_RECENTER, false).apply()
            scheduleTick(context, load(context))
        }

        private fun token(context: Context): String? = try {
            val f = File(context.dataDir, "app_flutter/yordamchi/auth.json")
            if (!f.exists()) null else JSONObject(f.readText()).optString("token", "").trim().ifEmpty { null }
        } catch (_: Throwable) { null }

        private fun open(context: Context, action: String, post: String? = null, tok: String? = token(context)): JSONObject? {
            if (tok == null) return null
            val c = URL("$ORIGIN/api?action=$action").openConnection() as HttpURLConnection
            c.connectTimeout = 10_000; c.readTimeout = 15_000
            c.setRequestProperty("Authorization", "Bearer $tok")
            c.setRequestProperty("Cache-Control", "no-store")
            try {
                if (post != null) {
                    c.requestMethod = "POST"; c.doOutput = true
                    c.setRequestProperty("Content-Type", "application/json")
                    c.outputStream.use { it.write(post.toByteArray()) }
                }
                if (c.responseCode != 200) return null
                return JSONObject(c.inputStream.bufferedReader().use { it.readText() })
            } finally {
                c.disconnect()
            }
        }

        private fun fetchWeather(): String? {
            val c = URL(WEATHER_URL).openConnection() as HttpURLConnection
            c.connectTimeout = 3_000
            c.readTimeout = 3_000
            try {
                if (c.responseCode != 200) return null
                val current = JSONObject(c.inputStream.bufferedReader().use { it.readText() }).optJSONObject("current") ?: return null
                val temp = current.optDouble("temperature_2m")
                if (!temp.isFinite()) return null
                val isDay = current.optInt("is_day", 1) == 1
                val icon = when (current.optInt("weather_code", -1)) {
                    0 -> if (isDay) "☀️" else "🌙"
                    1, 2 -> if (isDay) "🌤️" else "☁️"
                    3 -> "☁️"
                    45, 48 -> "🌫️"
                    in 51..67, in 80..82 -> "🌧️"
                    in 71..77, 85, 86 -> "❄️"
                    in 95..99 -> "⛈️"
                    else -> "🌡️"
                }
                return "$icon ${temp.roundToInt()}°C"
            } finally {
                c.disconnect()
            }
        }

        private fun hm(s: String): Int {
            val m = Regex("(\\d{1,2}):(\\d{2})").find(s) ?: return -1
            return m.groupValues[1].toInt() * 60 + m.groupValues[2].toInt()
        }

        private fun collect(root: JSONObject): JSONArray {
            val j = root.optJSONObject("data") ?: root
            val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
            val list = ArrayList<JSONObject>()
            fun scan(arr: JSONArray?, onlyToday: Boolean) {
                if (arr == null) return
                for (k in 0 until arr.length()) {
                    val p = arr.optJSONObject(k) ?: continue
                    if (onlyToday && !p.optString("date").startsWith(today)) continue
                    val groups = p.optJSONArray("task_groups")
                    val gl = ArrayList<JSONObject>()
                    if (groups != null && groups.length() > 0) { for (g in 0 until groups.length()) groups.optJSONObject(g)?.let { gl.add(it) } }
                    else gl.add(JSONObject().put("tasks", p.optJSONArray("tasks") ?: JSONArray()).put("time", "").put("name", ""))
                    var idx = 0
                    for (g in gl) {
                        val tasks = JSONArray()
                        val src = g.optJSONArray("tasks") ?: JSONArray()
                        for (t in 0 until src.length()) {
                            val task = src.optJSONObject(t)
                            val text = task?.optString("text", "")?.trim() ?: ""
                            if (text.isNotEmpty()) tasks.put(JSONObject().put("i", idx).put("t", text).put("s", task!!.optInt("status")))
                            idx++
                        }
                        if (tasks.length() == 0) continue
                        val time = g.optString("time", "")
                        val parts = time.split("-")
                        val name = g.optString("name", "").trim().ifEmpty { tasks.getJSONObject(0).optString("t") }
                        list.add(JSONObject().put("p", p.optLong("id")).put("name", name).put("time", time.trim())
                            .put("st", hm(parts[0])).put("en", if (parts.size > 1) hm(parts[1]) else -1).put("tasks", tasks))
                    }
                }
            }
            scan(j.optJSONArray("daily_routines"), false)
            scan(j.optJSONArray("todos"), true)
            for ((n, o) in list.withIndex()) o.put("o", n)
            list.sortBy { val st = it.optInt("st", -1); if (st < 0) 100000 + it.optInt("o") else st }
            return JSONArray(list)
        }

        private val mainHandler = android.os.Handler(android.os.Looper.getMainLooper())
        private val widgetThread = java.util.concurrent.Executors.newSingleThreadExecutor()
        private val refreshThread = java.util.concurrent.Executors.newSingleThreadExecutor()
        private val toggleThread = java.util.concurrent.Executors.newSingleThreadExecutor()
        private val refreshCallbacks = mutableListOf<() -> Unit>()
        private var refreshing = false
        private val pendingToggles = mutableSetOf<Pair<Long, Int>>()
        private var taskRevision = 0L

        private fun saveFinance(editor: android.content.SharedPreferences.Editor, summary: JSONObject, tok: String) {
            val card = balanceMoney(summary.getLong("card_balance"))
            val cash = balanceMoney(summary.getLong("cash_balance"))
            val total = balanceMoney(summary.getLong("total_balance"))
            val income = summary.getLong("today_income")
            val expense = summary.getLong("today_expense")
            editor.putString(KEY_BALANCE, "$card+$cash=$total")
                .putString(KEY_BALANCE_OWNER, balanceOwner(tok))
                .putLong(KEY_INC, income)
                .putLong(KEY_EXP, expense)
                .putString("widget_fin_day", summary.getString("today_date"))
        }

        fun updateFinance(context: Context, summary: JSONObject, tok: String) {
            widgetThread.execute {
                if (token(context) != tok) return@execute
                val editor = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                runCatching { saveFinance(editor, summary, tok); editor.apply(); renderAll(context) }
            }
        }

        fun refreshAsync(context: Context, done: (() -> Unit)? = null) {
            val app = context.applicationContext
            widgetThread.execute {
                if (done != null) refreshCallbacks.add(done)
                if (refreshing) return@execute
                refreshing = true
                val revision = taskRevision
                val canRefreshTasks = pendingToggles.isEmpty()
                refreshThread.execute {
                    val prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    val editor = prefs.edit()
                    val tok = token(app)
                    val nowMs = System.currentTimeMillis()
                    if (nowMs - prefs.getLong(KEY_WEATHER_CHECKED_AT, 0) !in 0 until 900_000L) {
                        editor.putLong(KEY_WEATHER_CHECKED_AT, nowMs)
                        runCatching { fetchWeather() }.getOrNull()?.let { editor.putString(KEY_WEATHER, it) }
                    }
                    val sections = if (canRefreshTasks) runCatching {
                        open(app, "boost_list", tok = tok)?.let { collect(it).toString() }
                    }.getOrNull() else null
                    try {
                        val finance = open(app, "finance_list&limit=1", tok = tok)
                        val summary = finance?.optJSONObject("summary")
                        if (tok != null && summary != null && finance.optBoolean("success")) {
                            saveFinance(editor, summary, tok)
                        }
                    } catch (_: Throwable) {}
                    widgetThread.execute {
                        try {
                            if (sections != null && taskRevision == revision && token(app) == tok) {
                                editor.putString(KEY, sections)
                            }
                            editor.apply()
                            renderAll(app)
                        } catch (error: Exception) {
                            android.util.Log.w("TodayWidget", "Widget refresh failed", error)
                        } finally {
                            refreshing = false
                            val callbacks = refreshCallbacks.toList()
                            refreshCallbacks.clear()
                            mainHandler.post { callbacks.forEach { it() } }
                        }
                    }
                }
            }
        }

        private fun findTask(sections: JSONArray, plan: Long, index: Int): JSONObject? {
            for (k in 0 until sections.length()) {
                val section = sections.getJSONObject(k)
                if (section.optLong("p") != plan) continue
                val tasks = section.getJSONArray("tasks")
                for (t in 0 until tasks.length()) {
                    val task = tasks.getJSONObject(t)
                    if (task.optInt("i") == index) return task
                }
            }
            return null
        }

        fun toggleAsync(context: Context, plan: Long, index: Int, done: (Boolean) -> Unit) {
            val app = context.applicationContext
            widgetThread.execute {
                val accepted = runCatching { toggleTask(app, plan, index) }.getOrDefault(false)
                mainHandler.post { done(accepted) }
            }
        }

        private fun toggleTask(app: Context, plan: Long, index: Int): Boolean {
            val key = plan to index
            if (key in pendingToggles) return false
            val sections = load(app)
            val task = findTask(sections, plan, index) ?: return false
            val tok = token(app) ?: return false
            val previous = task.optInt("s")
            val next = if (previous == 1) 0 else 1
            val prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            pendingToggles.add(key)
            taskRevision++
            task.put("s", next)
            prefs.edit().putString(KEY, sections.toString()).apply()
            toggleThread.execute {
                val saved = token(app) == tok && runCatching {
                    open(app, "boost_toggle_task", JSONObject().put("id", plan).put("index", index).toString(), tok)
                        ?.optBoolean("success") == true
                }.getOrDefault(false)
                widgetThread.execute {
                    pendingToggles.remove(key)
                    if (!saved && token(app) == tok) {
                        val current = load(app)
                        val currentTask = findTask(current, plan, index)
                        if (currentTask?.optInt("s") == next) {
                            currentTask.put("s", previous)
                            prefs.edit().putString(KEY, current.toString()).apply()
                            renderAll(app)
                        }
                        mainHandler.post {
                            android.widget.Toast.makeText(app, "Vazifa saqlanmadi. Qayta urinib ko‘ring.", android.widget.Toast.LENGTH_SHORT).show()
                        }
                    }
                }
            }
            renderAll(app)
            return true
        }
    }
}

class TodayWidgetService : RemoteViewsService() {
    override fun onGetViewFactory(intent: Intent): RemoteViewsFactory =
        if (intent.getStringExtra("mode") == "secs") SecFactory(applicationContext) else TaskFactory(applicationContext)

    private class SecFactory(val ctx: Context) : RemoteViewsFactory {
        private var secs = JSONArray()
        private var ci = -1
        private var pos = 0f
        private var base = 0
        private var markIdx = -1
        override fun onCreate() {}
        override fun onDataSetChanged() {
            secs = TodayWidget.load(ctx); ci = TodayWidget.currentIndex(secs)
            val pf = ctx.getSharedPreferences("yordamchi_prefs", Context.MODE_PRIVATE)
            val ap = TodayWidget.animPos
            val ab = TodayWidget.animBase
            pos = if (!ap.isNaN()) ap else pf.getFloat("widget_cpos", ci.toFloat())
            val b = if (ab >= 0) ab else pf.getInt("widget_cbase", -1)
            base = if (b >= 0) b else maxOf(0, Math.round(pos) - 1)
            // ▶ doim o'rtadagi qator yonida qotib turadi (siljish paytida ham joyidan qimirlamaydi).
            markIdx = if (b >= 0) minOf(b + 1, maxOf(0, secs.length() - 1)) else Math.round(pos)
        }
        override fun onDestroy() {}
        override fun getCount() = secs.length()
        /** Ro'yxat markazdagi bo'limdan bitta oldin boshlanadi; surib qolganlarini ko'rasiz. */
        private fun at(p: Int): Int { val n = secs.length(); return if (n == 0) 0 else (p + base) % n }
        override fun getViewAt(p: Int): RemoteViews {
            val rv = RemoteViews(ctx.packageName, R.layout.widget_sec)
            val idx = at(p)
            val o = secs.optJSONObject(idx) ?: return rv
            val d = Math.min(Math.abs(idx - pos), 2.5f)
            val sz = if (d <= 1f) 18f - 5f * d else 13f - 3f * (d - 1f)
            val a = (255 * Math.max(0.2f, 1f - 0.5f * d)).toInt()
            val st = o.optString("time").substringBefore("-").trim()
            val ts = o.optJSONArray("tasks")
            var done = 0
            if (ts != null) for (k in 0 until ts.length()) if (ts.getJSONObject(k).optInt("s") == 1) done++
            rv.setTextViewText(R.id.ws_mark, if (idx == markIdx) "▶" else "")
            rv.setFloat(R.id.ws_mark, "setTextSize", 16f)
            rv.setTextColor(R.id.ws_mark, ctx.getColor(R.color.w_accent))
            rv.setTextViewText(R.id.ws_time, st)
            rv.setTextViewText(R.id.ws_name, o.optString("name"))
            rv.setTextViewText(R.id.ws_cnt, if (d < 0.6f) "$done/${ts?.length() ?: 0}" else "")
            rv.setTextColor(R.id.ws_time, (a shl 24) or (ctx.getColor(R.color.w_hint) and 0x00FFFFFF))
            rv.setTextColor(R.id.ws_name, (a shl 24) or (ctx.getColor(R.color.w_fg) and 0x00FFFFFF))
            rv.setFloat(R.id.ws_name, "setTextSize", sz)
            rv.setFloat(R.id.ws_time, "setTextSize", Math.max(9f, sz - 5f))
            rv.setOnClickFillInIntent(R.id.ws_root, Intent().putExtra("key", "${o.optLong("p")}:${o.optInt("o")}").putExtra("idx", idx))
            return rv
        }
        override fun getLoadingView(): RemoteViews? = null
        override fun getViewTypeCount() = 1
        override fun getItemId(p: Int) = p.toLong()
        override fun hasStableIds() = false
    }

    private class TaskFactory(val ctx: Context) : RemoteViewsFactory {
        private var items = ArrayList<JSONObject>()
        private var plan = 0L
        override fun onCreate() {}
        override fun onDataSetChanged() {
            items = ArrayList()
            val a = TodayWidget.load(ctx)
            val sec = TodayWidget.openSection(ctx, a) ?: return
            plan = sec.optLong("p")
            val ts = sec.optJSONArray("tasks") ?: return
            for (k in 0 until ts.length()) items.add(ts.getJSONObject(k))
        }
        override fun onDestroy() {}
        override fun getCount() = items.size
        override fun getViewAt(pos: Int): RemoteViews {
            val rv = RemoteViews(ctx.packageName, R.layout.widget_item)
            val o = items.getOrNull(pos) ?: return rv
            val st = o.optInt("s")
            rv.setTextViewText(R.id.wi_text, o.optString("t"))
            rv.setTextViewText(R.id.wi_mark, if (st == 1) "☑" else if (st == 2) "▶" else "☐")
            rv.setTextColor(R.id.wi_mark, if (st == 1) Color.parseColor("#22C55E") else if (st == 2) Color.parseColor("#F59E0B") else ctx.getColor(R.color.w_hint))
            rv.setTextColor(R.id.wi_text, if (st == 1) ctx.getColor(R.color.w_hint) else ctx.getColor(R.color.w_fg))
            rv.setOnClickFillInIntent(R.id.wi_root, Intent().putExtra("plan", plan).putExtra("index", o.optInt("i")))
            return rv
        }
        override fun getLoadingView(): RemoteViews? = null
        override fun getViewTypeCount() = 1
        override fun getItemId(pos: Int) = pos.toLong()
        override fun hasStableIds() = false
    }
}
