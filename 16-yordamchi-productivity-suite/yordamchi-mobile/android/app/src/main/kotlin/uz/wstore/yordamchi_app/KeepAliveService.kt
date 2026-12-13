package uz.wstore.yordamchi_app

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

/**
 * Doimiy fon xizmati: ilova yopiq bo'lsa ham jarayonni tirik tutadi (Telegram kabi),
 * har 15 soniyada vaqti kelgan eslatmalarni tekshiradi va signallarni qayta o'rnatib turadi.
 */
class KeepAliveService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private var widgetDay = ""
    private var ticks = 0
    private val loop = object : Runnable {
        override fun run() {
            try {
                ReminderReceiver.fireOverdue(this@KeepAliveService)
                ticks++
                val day = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).apply {
                    timeZone = java.util.TimeZone.getTimeZone("Asia/Tashkent")
                }.format(java.util.Date())
                if (day != widgetDay) {
                    widgetDay = day
                    sendBroadcast(Intent(this@KeepAliveService, TodayWidget::class.java).setAction(TodayWidget.ACTION_TICK))
                }
                FinanceWatcher.check(this@KeepAliveService)
                if (ticks % 40 == 0) ReminderReceiver.restoreScheduledAlarms(this@KeepAliveService) // ~10 daqiqada
            } catch (_: Throwable) {}
            handler.postDelayed(this, 15_000L)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        running = true
        startAsForeground()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startAsForeground()
        handler.removeCallbacks(loop)
        handler.post(loop)
        return START_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // Ilova "so'nggi ilovalar"dan o'chirilganda ham xizmatni qayta ko'taramiz
        try {
            ReminderReceiver.restoreScheduledAlarms(this)
            val am = getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val pi = PendingIntent.getService(
                this, 9101, Intent(this, KeepAliveService::class.java),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            am.set(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + 1500, pi)
        } catch (_: Throwable) {}
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        running = false
        handler.removeCallbacks(loop)
        super.onDestroy()
    }

    private fun startAsForeground() {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm.getNotificationChannel(CH) == null) {
            val ch = NotificationChannel(CH, "Fonda ishlash", NotificationManager.IMPORTANCE_MIN).apply {
                description = "Ilova yopiq bo'lsa ham eslatmalar vaqtida kelishi uchun"
                setSound(null, null)
                enableVibration(false)
                setShowBadge(false)
            }
            nm.createNotificationChannel(ch)
        }
        val open = PendingIntent.getActivity(
            this, 9102, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val n: Notification = NotificationCompat.Builder(this, CH)
            .setSmallIcon(R.drawable.brand_monochrome)
            .setContentTitle("Yordamchi")
            .setContentText("Eslatmalar faol")
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setOngoing(true)
            .setShowWhen(false)
            .setContentIntent(open)
            .build()
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val type = if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0
                startForeground(NOTIF_ID, n, type)
            } else {
                startForeground(NOTIF_ID, n)
            }
        } catch (_: Throwable) {}
    }

    companion object {
        private const val CH = "yordamchi_service_v1"
        private const val NOTIF_ID = 2998
        @Volatile var running = false

        fun start(context: Context) {
            try {
                ContextCompat.startForegroundService(context, Intent(context, KeepAliveService::class.java))
            } catch (_: Throwable) {}
        }
    }
}
