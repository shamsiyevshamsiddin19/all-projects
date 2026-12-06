package uz.wstore.yordamchi_app

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import org.json.JSONArray
import org.json.JSONObject

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val act = intent.action
        if (act != null && act != ACTION_FIRE_REMINDER && act != ACTION_SNOOZE) {
            // Qayta yoqish, paket yangilanishi, vaqt/zona o'zgarishi: signallarni tiklaymiz va o'tkazib yuborilganini beramiz
            restoreScheduledAlarms(context)
            KeepAliveService.start(context)
            return
        }
        val id = intent.getIntExtra("id", 2001)
        val title = intent.getStringExtra("title") ?: "Yordamchi"
        val body = intent.getStringExtra("body") ?: ""
        val route = intent.getStringExtra("route") ?: "kun"
        val secName = intent.getStringExtra("secName") ?: ""
        val color = intent.getStringExtra("color") ?: ""
        val silent = intent.getBooleanExtra("silent", false)
        val icon = intent.getStringExtra("icon") ?: ""
        if (act == ACTION_SNOOZE) {
            // Bildirishnomani yopib, 10 daqiqadan keyin qaytaramiz
            (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(id)
            snoozeOnce(context, id, title, body, route, secName, color, silent, icon, 10 * 60 * 1000L)
            return
        }
        if (markFired(context, id)) {
            showAppNotification(context, id, title, body, route, secName, color, silent, icon)
        }
        KeepAliveService.start(context)
    }

    companion object {
        private const val PREF_FIRED = "yordamchi_fired_ids"

        /** true — bu xabar hali berilmagan (signal va xizmat ikki marta chiqarmasligi uchun). */
        @Synchronized
        fun markFired(context: Context, id: Int): Boolean {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val set = HashSet(prefs.getStringSet(PREF_FIRED, emptySet()) ?: emptySet())
            val key = id.toString()
            if (set.contains(key)) return false
            set.add(key)
            val trimmed = if (set.size > 600) set.toList().takeLast(400).toHashSet() else set
            prefs.edit().putStringSet(PREF_FIRED, trimmed).apply()
            return true
        }

        /** Vaqti kelgan (yoki oxirgi 20 daqiqada o'tib ketgan), lekin hali berilmagan xabarlarni beradi. */
        fun fireOverdue(context: Context) {
            try {
                val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                val raw = prefs.getString(PREF_SCHEDULED_JSON, null) ?: return
                val arr = JSONArray(raw)
                val now = System.currentTimeMillis()
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    val at = o.optLong("triggerAtMillis")
                    if (at > now || at < now - 20 * 60_000L) continue
                    val id = o.optInt("id")
                    if (!markFired(context, id)) continue
                    showAppNotification(
                        context, id, o.optString("title", "Yordamchi"), o.optString("body", ""),
                        o.optString("route", "kun"), o.optString("secName", ""), o.optString("color", ""),
                        o.optBoolean("silent", false), o.optString("icon", "")
                    )
                }
            } catch (_: Exception) {}
        }

        // v2: o'ziga xos ovozli kanal (Android kanal ovozini keyin o'zgartirib bo'lmaydi — yangi ID kerak)
        const val CHANNEL_ID = "yordamchi_alerts_v4"
        const val CHANNEL_QUIET_ID = "yordamchi_quiet_v4"
        const val ACTION_FIRE_REMINDER = "uz.wstore.yordamchi_app.FIRE_REMINDER"
        const val ACTION_SNOOZE = "uz.wstore.yordamchi_app.SNOOZE_REMINDER"
        private const val GROUP_KEY = "uz.wstore.yordamchi.GROUP"
        private const val SUMMARY_ID = 2999
        private const val CHANNEL_NAME = "Yordamchi bildirishnomalari"
        private const val PREFS_NAME = "yordamchi_prefs"
        private const val PREF_SCHEDULED_IDS = "yordamchi_scheduled_notif_ids"
        private const val PREF_SCHEDULED_JSON = "yordamchi_scheduled_notif_json"

        fun ensureChannel(context: Context) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                // Eski (standart ovozli) kanalni tozalaymiz
                for (old in listOf("yordamchi_reminders", "yordamchi_alerts_v2", "yordamchi_quiet_v2", "yordamchi_alerts_v3", "yordamchi_quiet_v3")) { try { nm.deleteNotificationChannel(old) } catch (_: Exception) {} }
                // DND ruxsati berilgan bo'lsa-yu, kanal hali "bezovta qilmang"ni chetlab o'tmasa — qayta yaratamiz
                try {
                    val ex = nm.getNotificationChannel(CHANNEL_ID)
                    if (ex != null && nm.isNotificationPolicyAccessGranted && !ex.canBypassDnd()) {
                        nm.deleteNotificationChannel(CHANNEL_ID)
                    }
                } catch (_: Exception) {}
                if (nm.getNotificationChannel(CHANNEL_ID) == null) {
                    val sound = Uri.parse("android.resource://${context.packageName}/${R.raw.yordamchi_notify}")
                    val attrs = AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                    val ch = NotificationChannel(CHANNEL_ID, CHANNEL_NAME, NotificationManager.IMPORTANCE_HIGH).apply {
                        description = "Kun hisobi, odatlar, vazifalar va eslatmalar"
                        setSound(sound, attrs)
                        enableVibration(true)
                        vibrationPattern = longArrayOf(0, 70, 60, 70, 60, 160)
                        enableLights(true)
                        lightColor = Color.parseColor("#4F8CFF")
                        lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
                        setShowBadge(true)
                        if (nm.isNotificationPolicyAccessGranted) setBypassDnd(true)
                    }
                    nm.createNotificationChannel(ch)
                }
                if (nm.getNotificationChannel(CHANNEL_QUIET_ID) == null) {
                    val quiet = NotificationChannel(CHANNEL_QUIET_ID, "$CHANNEL_NAME (ovozsiz)", NotificationManager.IMPORTANCE_HIGH).apply {
                        description = "Ovoz va tebranishsiz xabarlar"
                        setSound(null, null)
                        enableVibration(false)
                        lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
                    }
                    nm.createNotificationChannel(quiet)
                }
            }
        }

        /** Kompyuterdagi kartaga o'xshash: qora doira, oq ramka, oq bo'lim belgisi. */
        private fun badgeBitmap(context: Context, icon: String): Bitmap? {
            return try {
                val size = 160
                val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
                val c = Canvas(bmp)
                val p = Paint(Paint.ANTI_ALIAS_FLAG)
                p.style = Paint.Style.FILL; p.color = Color.BLACK
                c.drawCircle(size / 2f, size / 2f, size / 2f, p)
                p.style = Paint.Style.STROKE; p.color = Color.WHITE; p.strokeWidth = 7f
                c.drawCircle(size / 2f, size / 2f, size / 2f - 5f, p)
                val name = if (icon.isBlank()) "bell" else icon
                var resId = context.resources.getIdentifier("ic_sec_$name", "drawable", context.packageName)
                if (resId == 0) resId = context.resources.getIdentifier("ic_sec_bell", "drawable", context.packageName)
                val d = androidx.core.content.ContextCompat.getDrawable(context, resId)?.mutate()
                if (d != null) {
                    d.setBounds(40, 40, size - 40, size - 40)
                    d.draw(c)
                }
                bmp
            } catch (_: Exception) {
                try { BitmapFactory.decodeResource(context.resources, R.drawable.ic_notify_circle) } catch (_: Exception) { null }
            }
        }

        private fun piFlags(): Int =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M)
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            else PendingIntent.FLAG_UPDATE_CURRENT

        /** Eng ishonchli usul: setAlarmClock — Doze, batareya tejash va MIUI cheklovlarida ham ekran o'chiq paytda uyg'otadi. */
        fun scheduleAlarm(context: Context, am: AlarmManager, at: Long, pi: PendingIntent) {
            try {
                val open = PendingIntent.getActivity(
                    context, 7001,
                    Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                    PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)
                )
                am.setAlarmClock(AlarmManager.AlarmClockInfo(at, open), pi)
                return
            } catch (_: Exception) {}
            try {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            } catch (_: Exception) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            }
        }

        /** Bitta marta, 10 daqiqadan keyin qaytuvchi eslatma (jadvaldan mustaqil). */
        fun snoozeOnce(
            context: Context, id: Int, title: String, body: String, route: String,
            secName: String, color: String, silent: Boolean, icon: String, delayMs: Long
        ) {
            val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val intent = Intent(context, ReminderReceiver::class.java).apply {
                action = ACTION_FIRE_REMINDER
                putExtra("id", id); putExtra("title", title); putExtra("body", body); putExtra("route", route)
                putExtra("secName", secName); putExtra("color", color); putExtra("silent", silent); putExtra("icon", icon)
            }
            val pi = PendingIntent.getBroadcast(context, id + 5_000_000, intent, piFlags())
            val at = System.currentTimeMillis() + delayMs
            scheduleAlarm(context, am, at, pi)
        }

        fun applySchedule(context: Context, rawItems: List<Map<String, Any?>>): Int {
            ensureChannel(context)
            val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val piFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            } else {
                PendingIntent.FLAG_UPDATE_CURRENT
            }

            val oldIds = prefs.getStringSet(PREF_SCHEDULED_IDS, emptySet()) ?: emptySet()
            for (oldIdStr in oldIds) {
                val oid = oldIdStr.toIntOrNull() ?: continue
                val cancelIntent = Intent(context, ReminderReceiver::class.java).apply {
                    action = ACTION_FIRE_REMINDER
                }
                val cpi = PendingIntent.getBroadcast(context, oid, cancelIntent, piFlags)
                am.cancel(cpi)
            }

            val newIds = mutableSetOf<String>()
            val jsonArr = JSONArray()
            val nowMs = System.currentTimeMillis()

            for (item in rawItems) {
                val id = (item["id"] as? Number)?.toInt() ?: continue
                val triggerMs = (item["triggerAtMillis"] as? Number)?.toLong() ?: continue
                val overdue = triggerMs <= nowMs + 2000
                if (overdue && triggerMs < nowMs - 20 * 60_000L) continue
                val title = (item["title"] as? String) ?: "Yordamchi"
                val body = (item["body"] as? String) ?: ""
                val route = (item["route"] as? String) ?: "kun"
                val secName = (item["secName"] as? String) ?: ""
                val color = (item["color"] as? String) ?: ""
                val silent = (item["silent"] as? Boolean) ?: false
                val icon = (item["icon"] as? String) ?: ""

                val intent = Intent(context, ReminderReceiver::class.java).apply {
                    action = ACTION_FIRE_REMINDER
                    putExtra("id", id)
                    putExtra("title", title)
                    putExtra("body", body)
                    putExtra("route", route)
                    putExtra("secName", secName)
                    putExtra("color", color)
                    putExtra("silent", silent)
                    putExtra("icon", icon)
                }
                if (!overdue) {
                    val pi = PendingIntent.getBroadcast(context, id, intent, piFlags)
                    scheduleAlarm(context, am, triggerMs, pi)
                    newIds.add(id.toString())
                }
                jsonArr.put(
                    JSONObject()
                        .put("id", id)
                        .put("triggerAtMillis", triggerMs)
                        .put("title", title)
                        .put("body", body)
                        .put("route", route)
                        .put("secName", secName)
                        .put("color", color)
                        .put("silent", silent)
                        .put("icon", icon)
                )
            }

            prefs.edit()
                .putStringSet(PREF_SCHEDULED_IDS, newIds)
                .putString(PREF_SCHEDULED_JSON, jsonArr.toString())
                .apply()
            return newIds.size
        }

        fun restoreScheduledAlarms(context: Context) {
            try {
                val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                val raw = prefs.getString(PREF_SCHEDULED_JSON, null) ?: return
                val arr = JSONArray(raw)
                val list = mutableListOf<Map<String, Any?>>()
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    list.add(
                        mapOf(
                            "id" to o.optInt("id"),
                            "triggerAtMillis" to o.optLong("triggerAtMillis"),
                            "title" to o.optString("title", "Yordamchi"),
                            "body" to o.optString("body", ""),
                            "route" to o.optString("route", "kun"),
                            "secName" to o.optString("secName", ""),
                            "color" to o.optString("color", ""),
                            "silent" to o.optBoolean("silent", false),
                            "icon" to o.optString("icon", "")
                        )
                    )
                }
                applySchedule(context, list)
                fireOverdue(context)
            } catch (_: Exception) {}
        }

        fun showAppNotification(
            context: Context,
            id: Int,
            title: String,
            body: String,
            route: String = "kun",
            secName: String = "",
            colorHex: String = "",
            silent: Boolean = false,
            icon: String = ""
        ) {
            ensureChannel(context)
            val openIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra("route", route)
            }
            val pi = PendingIntent.getActivity(context, id, openIntent, piFlags())

            val snoozeIntent = Intent(context, ReminderReceiver::class.java).apply {
                action = ACTION_SNOOZE
                putExtra("id", id); putExtra("title", title); putExtra("body", body); putExtra("route", route)
                putExtra("secName", secName); putExtra("color", colorHex); putExtra("silent", silent); putExtra("icon", icon)
            }
            val snoozePi = PendingIntent.getBroadcast(context, id + 7_000_000, snoozeIntent, piFlags())

            val largeIcon = badgeBitmap(context, icon)

            val accent = try { Color.parseColor(colorHex) } catch (_: Exception) { Color.parseColor("#4F8CFF") }
            val cleanTitle = title.replace(Regex("^[\\p{So}\\p{Cn}\\uFE0F\\u200D\\s]+"), "").ifBlank { title }

            val builder = NotificationCompat.Builder(context, if (silent) CHANNEL_QUIET_ID else CHANNEL_ID)
                .setSmallIcon(R.drawable.brand_monochrome)
                .setColor(accent)
                .setContentTitle(cleanTitle.ifBlank { "Yordamchi" })
                .setContentText(body.lineSequence().firstOrNull() ?: "")
                .setStyle(NotificationCompat.BigTextStyle().bigText(body).setSummaryText(if (secName.isNotBlank()) secName else null))
                .setSubText(secName.ifBlank { null })
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setShowWhen(true)
                .setWhen(System.currentTimeMillis())
                .setAutoCancel(true)
                .setGroup(GROUP_KEY)
                .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
                .setContentIntent(pi)
                .addAction(0, "Keyinroq · 10 daq", snoozePi)

            if (!silent && Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                builder.setSound(Uri.parse("android.resource://${context.packageName}/${R.raw.yordamchi_notify}"))
                builder.setVibrate(longArrayOf(0, 70, 60, 70, 60, 160))
            }
            if (largeIcon != null) builder.setLargeIcon(largeIcon)

            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.notify(id, builder.build())

            // Guruh sarlavhasi: bir nechta xabar bitta "Yordamchi" bloki ichiga yig'iladi
            val summary = NotificationCompat.Builder(context, CHANNEL_QUIET_ID)
                .setSmallIcon(R.drawable.brand_monochrome)
                .setColor(Color.parseColor("#4F8CFF"))
                .setContentTitle("Yordamchi")
                .setContentText("Yangi bildirishnomalar")
                .setGroup(GROUP_KEY)
                .setGroupSummary(true)
                .setAutoCancel(true)
                .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
                .setContentIntent(pi)
                .build()
            nm.notify(SUMMARY_ID, summary)
        }
    }
}
