package uz.wstore.yordamchi_app

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.os.Build
import androidx.core.app.NotificationCompat
import org.json.JSONArray
import org.json.JSONObject

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val act = intent.action
        if (act == Intent.ACTION_BOOT_COMPLETED || act == Intent.ACTION_MY_PACKAGE_REPLACED) {
            restoreScheduledAlarms(context)
            return
        }
        if (act != null && act != ACTION_FIRE_REMINDER) {
            return
        }
        val id = intent.getIntExtra("id", 2001)
        val title = intent.getStringExtra("title") ?: "Yordamchi"
        val body = intent.getStringExtra("body") ?: ""
        val route = intent.getStringExtra("route") ?: "kun"
        showAppNotification(context, id, title, body, route)
    }

    companion object {
        const val CHANNEL_ID = "yordamchi_reminders"
        const val ACTION_FIRE_REMINDER = "uz.wstore.yordamchi_app.FIRE_REMINDER"
        private const val CHANNEL_NAME = "Yordamchi bildirishnomalari"
        private const val PREFS_NAME = "yordamchi_prefs"
        private const val PREF_SCHEDULED_IDS = "yordamchi_scheduled_notif_ids"
        private const val PREF_SCHEDULED_JSON = "yordamchi_scheduled_notif_json"

        fun ensureChannel(context: Context) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                if (nm.getNotificationChannel(CHANNEL_ID) == null) {
                    val ch = NotificationChannel(
                        CHANNEL_ID,
                        CHANNEL_NAME,
                        NotificationManager.IMPORTANCE_HIGH
                    ).apply {
                        description = "Kun hisobi, odatlar, vazifalar va eslatmalar"
                        enableVibration(true)
                    }
                    nm.createNotificationChannel(ch)
                }
            }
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
                if (triggerMs <= nowMs + 2000) continue
                val title = (item["title"] as? String) ?: "Yordamchi"
                val body = (item["body"] as? String) ?: ""
                val route = (item["route"] as? String) ?: "kun"

                val intent = Intent(context, ReminderReceiver::class.java).apply {
                    action = ACTION_FIRE_REMINDER
                    putExtra("id", id)
                    putExtra("title", title)
                    putExtra("body", body)
                    putExtra("route", route)
                }
                val pi = PendingIntent.getBroadcast(context, id, intent, piFlags)
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        if (am.canScheduleExactAlarms()) {
                            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerMs, pi)
                        } else {
                            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerMs, pi)
                        }
                    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerMs, pi)
                    } else {
                        am.setExact(AlarmManager.RTC_WAKEUP, triggerMs, pi)
                    }
                } catch (_: SecurityException) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerMs, pi)
                    } else {
                        am.set(AlarmManager.RTC_WAKEUP, triggerMs, pi)
                    }
                }
                newIds.add(id.toString())
                jsonArr.put(
                    JSONObject()
                        .put("id", id)
                        .put("triggerAtMillis", triggerMs)
                        .put("title", title)
                        .put("body", body)
                        .put("route", route)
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
                            "route" to o.optString("route", "kun")
                        )
                    )
                }
                applySchedule(context, list)
            } catch (_: Exception) {}
        }

        fun showAppNotification(
            context: Context,
            id: Int,
            title: String,
            body: String,
            route: String = "kun"
        ) {
            ensureChannel(context)
            val openIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra("route", route)
            }
            val piFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            } else {
                PendingIntent.FLAG_UPDATE_CURRENT
            }
            val pi = PendingIntent.getActivity(context, id, openIntent, piFlags)

            val largeIcon = try {
                BitmapFactory.decodeResource(context.resources, R.drawable.ic_notify_circle)
            } catch (_: Exception) {
                null
            }

            val builder = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.brand_monochrome)
                .setContentTitle(title.ifBlank { "Yordamchi" })
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(pi)

            if (largeIcon != null) {
                builder.setLargeIcon(largeIcon)
            }

            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.notify(id, builder.build())
        }
    }
}
