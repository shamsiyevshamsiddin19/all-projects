package uz.wstore.yordamchi_app

import android.Manifest
import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File

class MainActivity : FlutterActivity() {
    companion object {
        private const val CHANNEL = "uz.wstore.yordamchi/updater"
        private const val REQ_POST_NOTIFICATIONS = 4102
        private const val PREF_SCHEDULED_IDS = "yordamchi_scheduled_notif_ids"
    }

    private var pendingNotif: Triple<Int, String, String>? = null
    private var pendingNotifRoute: String = "kun"

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_POST_NOTIFICATIONS) {
            val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
            val p = pendingNotif
            pendingNotif = null
            if (granted && p != null) {
                ReminderReceiver.showAppNotification(this, p.first, p.second, p.third, pendingNotifRoute)
            }
        }
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, CHANNEL).setMethodCallHandler { call, result ->
            when (call.method) {
                "getVersion" -> {
                    try {
                        val pkgInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            packageManager.getPackageInfo(packageName, android.content.pm.PackageManager.PackageInfoFlags.of(0))
                        } else {
                            @Suppress("DEPRECATION")
                            packageManager.getPackageInfo(packageName, 0)
                        }
                        result.success(pkgInfo.versionName ?: "1.0.0")
                    } catch (e: Exception) {
                        result.success("1.0.0")
                    }
                }
                "getDeviceName" -> {
                    val m = (Build.MANUFACTURER ?: "").trim()
                    val mdl = (Build.MODEL ?: "").trim()
                    val full = if (mdl.lowercase().startsWith(m.lowercase())) mdl else "$m $mdl".trim()
                    result.success(if (full.isNotEmpty()) full else "Android")
                }
                "installApk" -> {
                    val path = call.argument<String>("path") ?: ""
                    val apkFile = File(path)
                    if (!apkFile.exists()) {
                        result.error("NO_FILE", "APK topilmadi: $path", null)
                        return@setMethodCallHandler
                    }
                    try {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !packageManager.canRequestPackageInstalls()) {
                            val permIntent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES).apply {
                                data = Uri.parse("package:$packageName")
                                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                            }
                            startActivity(permIntent)
                            result.success("needs_permission")
                            return@setMethodCallHandler
                        }
                        val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", apkFile)
                        val intent = Intent(Intent.ACTION_VIEW).apply {
                            setDataAndType(uri, "application/vnd.android.package-archive")
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                        startActivity(intent)
                        result.success("started")
                    } catch (e: Exception) {
                        result.error("INSTALL_ERR", e.message, null)
                    }
                }
                "requestNotifyPermission" -> {
                    ReminderReceiver.ensureChannel(this)
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        val granted = ContextCompat.checkSelfPermission(
                            this,
                            Manifest.permission.POST_NOTIFICATIONS
                        ) == PackageManager.PERMISSION_GRANTED
                        if (!granted) {
                            ActivityCompat.requestPermissions(
                                this,
                                arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                                REQ_POST_NOTIFICATIONS
                            )
                            result.success("requested")
                        } else {
                            result.success("granted")
                        }
                    } else {
                        result.success("granted")
                    }
                }
                "showNotification" -> {
                    try {
                        val id = call.argument<Int>("id") ?: (System.currentTimeMillis() % 100000).toInt()
                        val title = call.argument<String>("title") ?: "Yordamchi"
                        val body = call.argument<String>("body") ?: ""
                        val route = call.argument<String>("route") ?: "kun"
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            val granted = ContextCompat.checkSelfPermission(
                                this,
                                Manifest.permission.POST_NOTIFICATIONS
                            ) == PackageManager.PERMISSION_GRANTED
                            if (!granted) {
                                pendingNotif = Triple(id, title, body)
                                pendingNotifRoute = route
                                ActivityCompat.requestPermissions(
                                    this,
                                    arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                                    REQ_POST_NOTIFICATIONS
                                )
                                result.success(true)
                                return@setMethodCallHandler
                            }
                        }
                        ReminderReceiver.showAppNotification(this, id, title, body, route)
                        result.success(true)
                    } catch (e: Exception) {
                        result.error("NOTIFY_ERR", e.message, null)
                    }
                }
                "scheduleNotifications" -> {
                    try {
                        ReminderReceiver.ensureChannel(this)
                        val am = getSystemService(Context.ALARM_SERVICE) as AlarmManager
                        val prefs = getSharedPreferences("yordamchi_prefs", Context.MODE_PRIVATE)
                        val piFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                        } else {
                            PendingIntent.FLAG_UPDATE_CURRENT
                        }
                        // Avval oldingi rejalashtirilgan signallarni bekor qilamiz
                        val oldIds = prefs.getStringSet(PREF_SCHEDULED_IDS, emptySet()) ?: emptySet()
                        for (oldIdStr in oldIds) {
                            val oid = oldIdStr.toIntOrNull() ?: continue
                            val cancelIntent = Intent(this, ReminderReceiver::class.java)
                            val cpi = PendingIntent.getBroadcast(this, oid, cancelIntent, piFlags)
                            am.cancel(cpi)
                        }

                        val rawItems = call.argument<List<Map<String, Any?>>>("items") ?: emptyList()
                        val newIds = mutableSetOf<String>()
                        val nowMs = System.currentTimeMillis()
                        for (item in rawItems) {
                            val id = (item["id"] as? Number)?.toInt() ?: continue
                            val triggerMs = (item["triggerAtMillis"] as? Number)?.toLong() ?: continue
                            if (triggerMs <= nowMs + 2000) continue
                            val title = (item["title"] as? String) ?: "Yordamchi"
                            val body = (item["body"] as? String) ?: ""
                            val route = (item["route"] as? String) ?: "kun"

                            val intent = Intent(this, ReminderReceiver::class.java).apply {
                                putExtra("id", id)
                                putExtra("title", title)
                                putExtra("body", body)
                                putExtra("route", route)
                            }
                            val pi = PendingIntent.getBroadcast(this, id, intent, piFlags)
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerMs, pi)
                            } else {
                                am.set(AlarmManager.RTC_WAKEUP, triggerMs, pi)
                            }
                            newIds.add(id.toString())
                        }
                        prefs.edit().putStringSet(PREF_SCHEDULED_IDS, newIds).apply()
                        result.success(newIds.size)
                    } catch (e: Exception) {
                        result.error("SCHEDULE_ERR", e.message, null)
                    }
                }
                else -> result.notImplemented()
            }
        }
    }
}
