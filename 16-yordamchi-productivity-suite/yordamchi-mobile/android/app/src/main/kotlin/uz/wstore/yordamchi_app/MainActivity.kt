package uz.wstore.yordamchi_app

import android.Manifest
import android.app.AlarmManager
import android.app.DownloadManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.PowerManager
import androidx.core.app.NotificationManagerCompat
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.Settings
import android.view.WindowManager
import android.webkit.MimeTypeMap
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File

class MainActivity : FlutterActivity() {
    companion object {
        private const val CHANNEL = "uz.wstore.yordamchi/updater"
        private const val REQ_POST_NOTIFICATIONS = 4102
        private const val REQ_UPLOAD_FILES = 4103
    }

    private var pendingFilePicker: MethodChannel.Result? = null
    private var methodChannel: MethodChannel? = null
    private var pendingNotif: Triple<Int, String, String>? = null
    private var pendingNotifRoute: String = "kun"
    private var pendingOpenRoute: String? = null
    private var autoAskedPerm: Boolean = false

    private var timerSystemBarsHidden = false
    private var previousCutoutMode: Int? = null

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus && timerSystemBarsHidden) applyTimerSystemBars()
    }

    private fun setTimerCutoutMode(fullscreen: Boolean) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return
        val attributes = window.attributes
        if (fullscreen) {
            if (previousCutoutMode != null) return
            previousCutoutMode = attributes.layoutInDisplayCutoutMode
            attributes.layoutInDisplayCutoutMode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
            } else {
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        } else {
            attributes.layoutInDisplayCutoutMode = previousCutoutMode ?: return
            previousCutoutMode = null
        }
        window.attributes = attributes
    }

    private fun applyTimerSystemBars() {
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        val bars = WindowInsetsCompat.Type.statusBars() or WindowInsetsCompat.Type.navigationBars()
        if (timerSystemBarsHidden) {
            controller.systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            controller.hide(bars)
        } else {
            controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_DEFAULT
            controller.show(bars)
        }
    }

    override fun onPostResume() {
        super.onPostResume()
        ReminderReceiver.ensureChannel(this)
        if (!autoAskedPerm && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            autoAskedPerm = true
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
            }
        }
        val r = intent?.getStringExtra("route")
        if (!r.isNullOrBlank()) {
            intent?.removeExtra("route")
            dispatchRouteToFlutter(r)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val r = intent.getStringExtra("route")
        if (!r.isNullOrBlank()) {
            intent.removeExtra("route")
            dispatchRouteToFlutter(r)
        }
    }

    private fun dispatchRouteToFlutter(route: String) {
        val ch = methodChannel
        if (ch != null) {
            ch.invokeMethod("navigate", route)
        } else {
            pendingOpenRoute = route
        }
    }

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

    @Deprecated("Deprecated by Android")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQ_UPLOAD_FILES) return
        val files = mutableListOf<String>()
        if (resultCode == RESULT_OK && data != null) {
            val selected = data.clipData
            if (selected != null) {
                for (i in 0 until selected.itemCount) files.add(selected.getItemAt(i).uri.toString())
            } else {
                data.data?.let { files.add(it.toString()) }
            }
        }
        pendingFilePicker?.success(files)
        pendingFilePicker = null
    }

    // Ilovadan chiqilganda/qaytilganda bosh ekran vidjetini yangilaymiz.
    override fun onPause() { super.onPause(); try { TodayWidget.refreshAsync(this) } catch (_: Throwable) {} }
    override fun onResume() { super.onResume(); try { TodayWidget.refreshAsync(this) } catch (_: Throwable) {} }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        KeepAliveService.start(this)
        super.configureFlutterEngine(flutterEngine)
        val ch = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, CHANNEL)
        methodChannel = ch
        ch.setMethodCallHandler { call, result ->
            when (call.method) {
                "timerSystemBars" -> {
                    timerSystemBarsHidden = call.argument<Boolean>("hidden") == true
                    setTimerCutoutMode(call.argument<Boolean>("fullscreen") == true)
                    applyTimerSystemBars()
                    result.success(null)
                }
                "pickUploadFiles" -> {
                    if (pendingFilePicker != null) {
                        result.success(emptyList<String>())
                    } else {
                        val types = call.argument<List<String>>("mimeTypes").orEmpty()
                            .flatMap { it.split(",") }.mapNotNull {
                                val type = it.trim().lowercase()
                                when {
                                    "/" in type -> type
                                    type.startsWith(".") -> MimeTypeMap.getSingleton()
                                        .getMimeTypeFromExtension(type.drop(1))
                                    else -> null
                                }
                            }.distinct()
                        val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
                            addCategory(Intent.CATEGORY_OPENABLE)
                            type = types.singleOrNull() ?: "*/*"
                            if (types.size > 1) putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray())
                            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, call.argument<Boolean>("multiple") == true)
                        }
                        try {
                            pendingFilePicker = result
                            @Suppress("DEPRECATION")
                            startActivityForResult(intent, REQ_UPLOAD_FILES)
                        } catch (e: Exception) {
                            pendingFilePicker = null
                            result.error("MEDIA_PICKER", e.message, null)
                        }
                    }
                }
                "openMediaLink" -> {
                    try {
                        val url = Uri.parse(requireNotNull(call.argument<String>("url")))
                        require(url.scheme == "https" && !url.host.isNullOrBlank() && url.userInfo.isNullOrEmpty())
                        startActivity(Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE))
                        result.success(null)
                    } catch (error: Exception) {
                        result.error("OPEN_LINK", error.message, null)
                    }
                }
                "downloadMedia" -> {
                    try {
                        val url = Uri.parse(requireNotNull(call.argument<String>("url")))
                        require(url.scheme == "http" && url.host == "127.0.0.1" && url.path == "/api")
                        require(url.getQueryParameter("action") == "media_download")
                        val rawName = call.argument<String>("name").orEmpty()
                        val name = rawName.map { c ->
                            if (c.isISOControl() || c in "/\\:*?\"<>|") '_' else c
                        }.joinToString("").trim().trimStart('.').ifBlank { "Media" }
                        val request = DownloadManager.Request(url)
                            .setTitle(name)
                            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
                        } else {
                            request.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, name)
                        }
                        getSystemService(DownloadManager::class.java).enqueue(request)
                        result.success(null)
                    } catch (e: Exception) {
                        result.error("MEDIA_DOWNLOAD", e.message, null)
                    }
                }
                "getVersion" -> {
                    try {
                        val pkgInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            packageManager.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
                        } else {
                            @Suppress("DEPRECATION")
                            packageManager.getPackageInfo(packageName, 0)
                        }
                        result.success(pkgInfo.versionName ?: "1.0.0")
                    } catch (_: Exception) {
                        result.success("1.0.0")
                    }
                }
                "getDeviceName" -> {
                    val m = (Build.MANUFACTURER ?: "").trim()
                    val mdl = (Build.MODEL ?: "").trim()
                    val full = if (mdl.lowercase().startsWith(m.lowercase())) mdl else "$m $mdl".trim()
                    result.success(if (full.isNotEmpty()) full else "Android")
                }
                // G'ildirak sahifasidan ortga: ilova fonga o'tadi, bosh ekran (vidjet) ko'rinadi.
                "moveToBack" -> { moveTaskToBack(true); result.success(true) }
                "widgetSections" -> result.success(getSharedPreferences("yordamchi_prefs", Context.MODE_PRIVATE).getString("widget_sections_v2", "[]"))
                "widgetToggle" -> {
                    val plan = (call.argument<Number>("plan") ?: 0).toLong()
                    val index = (call.argument<Number>("index") ?: -1).toInt()
                    TodayWidget.toggleAsync(this, plan, index) { result.success(it) }
                }
                "widgetRefresh" -> {
                    var sent = false
                    val handler = android.os.Handler(mainLooper)
                    val timeout = Runnable {
                        sent = true
                        result.success(false)
                    }
                    handler.postDelayed(timeout, 6000)
                    TodayWidget.refreshAsync(this) {
                        if (!sent) {
                            sent = true
                            handler.removeCallbacks(timeout)
                            result.success(true)
                        }
                    }
                }
                "consumePendingRoute" -> {
                    val r = pendingOpenRoute
                    pendingOpenRoute = null
                    result.success(r ?: "")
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
                        val secName = call.argument<String>("secName") ?: ""
                        val color = call.argument<String>("color") ?: ""
                        val silent = call.argument<Boolean>("silent") ?: false
                        val iconName = call.argument<String>("icon") ?: ""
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
                        ReminderReceiver.showAppNotification(this, id, title, body, route, secName, color, silent, iconName)
                        result.success(true)
                    } catch (e: Exception) {
                        result.error("NOTIFY_ERR", e.message, null)
                    }
                }
                "notifyHealth" -> {
                    try {
                        ReminderReceiver.ensureChannel(this)
                        val am = getSystemService(Context.ALARM_SERVICE) as AlarmManager
                        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
                        val exact = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) am.canScheduleExactAlarms() else true
                        val prefs = getSharedPreferences("yordamchi_prefs", Context.MODE_PRIVATE)
                        val scheduled = (prefs.getStringSet("yordamchi_scheduled_notif_ids", emptySet()) ?: emptySet()).size
                        result.success(
                            mapOf(
                                "notifEnabled" to NotificationManagerCompat.from(this).areNotificationsEnabled(),
                                "exactAlarm" to exact,
                                "batteryIgnored" to pm.isIgnoringBatteryOptimizations(packageName),
                                "autostart" to miuiAutostart(),
                                "headsUp" to headsUpEnabled(),
                                "service" to KeepAliveService.running,
                                "dndOn" to dndOn(),
                                "dndBypass" to dndBypass(),
                                "manufacturer" to Build.MANUFACTURER.lowercase(),
                                "scheduled" to scheduled
                            )
                        )
                    } catch (e: Exception) {
                        result.error("HEALTH_ERR", e.message, null)
                    }
                }
                "notifyFix" -> {
                    try {
                        val kind = call.argument<String>("kind") ?: "notif"
                        val pkg = Uri.parse("package:$packageName")
                        val intent = when (kind) {
                            "exact" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S)
                                Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg) else Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)
                            "battery" -> Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg)
                            "service" -> { KeepAliveService.start(this); null }
                            "dnd" -> Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)
                            "svcicon" -> Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                                .putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                                .putExtra(Settings.EXTRA_CHANNEL_ID, "yordamchi_service_v1")
                            "headsup" -> Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                                .putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                                .putExtra(Settings.EXTRA_CHANNEL_ID, ReminderReceiver.CHANNEL_ID)
                            "autostart" -> Intent().setComponent(
                                ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")
                            )
                            else -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                        }
                        if (intent != null) {
                            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                            try {
                                startActivity(intent)
                            } catch (_: Exception) {
                                startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                            }
                        }
                        result.success(true)
                    } catch (e: Exception) {
                        result.error("FIX_ERR", e.message, null)
                    }
                }
                "scheduleNotifications" -> {
                    try {
                        val rawItems = call.argument<List<Map<String, Any?>>>("items") ?: emptyList()
                        val count = ReminderReceiver.applySchedule(this, rawItems)
                        result.success(count)
                    } catch (e: Exception) {
                        result.error("SCHEDULE_ERR", e.message, null)
                    }
                }
                else -> result.notImplemented()
            }
        }
    }

    // Xiaomi/MIUI/HyperOS: "Avtomatik ishga tushish" holati (AppOps 10008). true/false, noma'lum bo'lsa null.
    private fun miuiAutostart(): Boolean? {
        val m = Build.MANUFACTURER.lowercase()
        if (!(m.contains("xiaomi") || m.contains("redmi") || m.contains("poco"))) return null
        return try {
            val ops = getSystemService(Context.APP_OPS_SERVICE) as android.app.AppOpsManager
            val meth = ops.javaClass.getMethod(
                "checkOpNoThrow", Int::class.javaPrimitiveType, Int::class.javaPrimitiveType, String::class.java
            )
            val r = meth.invoke(ops, 10008, android.os.Process.myUid(), packageName) as Int
            r == android.app.AppOpsManager.MODE_ALLOWED
        } catch (_: Throwable) {
            null
        }
    }

    // Xabar ekran tepasidan (heads-up) chiqishi uchun kanal muhimligi HIGH bo'lishi kerak
    private fun headsUpEnabled(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as android.app.NotificationManager
        val ch = nm.getNotificationChannel(ReminderReceiver.CHANNEL_ID) ?: return true
        return ch.importance >= android.app.NotificationManager.IMPORTANCE_HIGH
    }

    private fun dndOn(): Boolean {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as android.app.NotificationManager
        return nm.currentInterruptionFilter > android.app.NotificationManager.INTERRUPTION_FILTER_ALL
    }

    private fun dndBypass(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as android.app.NotificationManager
        return nm.getNotificationChannel(ReminderReceiver.CHANNEL_ID)?.canBypassDnd() ?: false
    }
}
