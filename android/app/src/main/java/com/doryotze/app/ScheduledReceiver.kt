package com.doryotze.app

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.TimeUnit

/**
 * Scheduled sending on Android.
 * Every pending item gets an alarm at its scheduledAt moment; a 15-minute periodic WorkManager
 * job (the minimum interval Android allows) is the safety net after reboots, app updates or when
 * exact alarms are not permitted. WorkManager runs survive a process restart, unlike in-memory timers.
 */
object Scheduler {
    private const val CHANNEL_ID = "scheduled_send"
    private const val RC_BASE = 4100

    fun channel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = context.getSystemService(NotificationManager::class.java) ?: return
            if (nm.getNotificationChannel(CHANNEL_ID) == null) {
                nm.createNotificationChannel(
                    NotificationChannel(CHANNEL_ID, "שליחות מתוזמנות", NotificationManager.IMPORTANCE_DEFAULT).apply {
                        description = "תוצאות של שליחות מתוזמנות"
                    })
            }
        }
    }

    fun canExact(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
        val am = context.getSystemService(AlarmManager::class.java) ?: return false
        return am.canScheduleExactAlarms()
    }

    private fun pending(context: Context): List<JSONObject> {
        val store = DataStore(context)
        val a = store.data.optJSONArray("scheduled") ?: return emptyList()
        val out = ArrayList<JSONObject>()
        for (i in 0 until a.length()) a.optJSONObject(i)?.takeIf { it.string("status") == "scheduled" }?.let { out.add(it) }
        return out
    }

    private fun rcFor(id: String): Int = RC_BASE + (id.hashCode() and 0x0FFF)

    private fun pendingIntent(context: Context, id: String): PendingIntent {
        val intent = Intent(context, ScheduledReceiver::class.java).apply {
            action = ScheduledReceiver.ACTION_SEND_ITEM
            data = android.net.Uri.parse("doryotze://scheduled/" + id)
            putExtra(ScheduledReceiver.EXTRA_ID, id)
        }
        return PendingIntent.getBroadcast(context, rcFor(id), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    /** (Re)arms one alarm for each scheduled item that still has its schedule. */
    fun sync(context: Context) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val now = System.currentTimeMillis()
        for (item in pending(context)) {
            val id = item.string("id")
            if (id.isBlank()) continue
            val whenMs = Times.parse(item.string("scheduledAt"))
            if (whenMs == Long.MIN_VALUE) continue
            val pi = pendingIntent(context, id)
            val trigger = if (whenMs < now) now + 500 else whenMs
            try {
                if (canExact(context)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pi)
                else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pi)
            } catch (_: SecurityException) {
                try { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pi) } catch (_: Exception) { }
            } catch (_: Exception) { }
        }
    }

    /** Called from the UI thread after schedule changes: arms alarms and refreshes the state. */
    fun scheduleAll(context: Context) {
        try { sync(context) } catch (_: Exception) { }
        try {
            val intent = Intent(context, ScheduledReceiver::class.java).apply { action = ScheduledReceiver.ACTION_TICK }
            context.sendBroadcast(intent)
        } catch (_: Exception) { }
    }
}

class ScheduledReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED -> {
                Scheduler.sync(context)
                DorYotzeWorker.enqueuePeriodic(context)
            }
            ACTION_TICK -> {
                // Wake-up point: process everything that is due now, then re-arm the alarms.
                val pending = goAsync()
                ScheduledSender.runAsync(context) { pending.finish() }
            }
            ACTION_SEND_ITEM -> {
                val id = intent.getStringExtra(EXTRA_ID) ?: return
                val pending = goAsync()
                ScheduledSender.runAsync(context, listOf(id)) { pending.finish() }
            }
        }
    }

    companion object {
        const val ACTION_SEND_ITEM = "com.doryotze.app.SEND_SCHEDULED_ITEM"
        const val ACTION_TICK = "com.doryotze.app.SCHEDULER_TICK"
        const val EXTRA_ID = "id"
    }
}

/** Runs the actual sending on one background thread; refreshes the UI when the activity is open. */
object ScheduledSender {
    private val executor = Executors.newSingleThreadExecutor { r -> Thread(r, "doryotze-scheduler").apply { isDaemon = true } }

    fun runAsync(context: Context, onlyIds: List<String>? = null, done: () -> Unit = {}): Future<*> {
        val app = context.applicationContext
        return executor.submit {
            try {
                var sentNow = 0
                val store = DataStore(app)
                val engine = MailEngine(store, app)
                val now = System.currentTimeMillis()
                val ids = ArrayList<String>()
                val a = store.data.optJSONArray("scheduled") ?: JSONArray()
                for (i in 0 until a.length()) {
                    val item = a.optJSONObject(i) ?: continue
                    val id = item.string("id")
                    if (onlyIds != null && id !in onlyIds) continue
                    if (item.string("status") != "scheduled") continue
                    val whenMs = Times.parse(item.string("scheduledAt"))
                    if (whenMs == Long.MIN_VALUE || whenMs > now + 1_000) continue
                    ids.add(id)
                }
                for (id in ids) {
                    val (sent, error) = engine.attemptScheduled(id)
                    if (sent != null) sentNow++
                    notifyResult(app, engine, id, sent?.string("subject") ?: findSubject(store, id), error)
                }
                Scheduler.sync(app)
                if (sentNow > 0) app.sendBroadcast(Intent(MainActivity.ACTION_REFRESH).setPackage(app.packageName))
            } catch (_: Exception) {
                // Errors are stored per item; never crash the receiver.
            } finally {
                try { done() } catch (_: Exception) { }
            }
        }
    }

    private fun findSubject(store: DataStore, id: String): String {
        val a = store.data.optJSONArray("scheduled") ?: return ""
        for (i in 0 until a.length()) { val o = a.optJSONObject(i); if (o != null && o.string("id") == id) return o.string("subject") }
        return ""
    }

    private fun notifyResult(context: Context, engine: MailEngine, id: String, subject: String, error: String?) {
        try {
            val settings = engine.store.data.optJSONObject("settings") ?: JSONObject()
            if (!settings.bool("desktopNotifications", true)) return
            Scheduler.channel(context)
            val nm = NotificationManagerCompat.from(context)
            if (!nm.areNotificationsEnabled()) return
            val launch = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            val title = if (error == null) "נשלח מייל מתוזמן" else "שליחה מתוזמנת נכשלה"
            val subj = subject.ifBlank { "(ללא נושא)" }
            val text = if (error == null) subj else subj + " — " + error
            val n = NotificationCompat.Builder(context, "scheduled_send")
                .setSmallIcon(if (error == null) R.drawable.ic_stat_sent else R.drawable.ic_stat_failed)
                .setContentTitle(title).setContentText(text).setStyle(NotificationCompat.BigTextStyle().bigText(text))
                .setAutoCancel(true).setContentIntent(launch).build()
            try { nm.notify(("sched-" + id).hashCode(), n) } catch (_: SecurityException) { }
        } catch (_: Exception) { }
    }
}

/** Safety-net periodic worker (15 minutes, the minimum interval WorkManager allows). */
class DorYotzeWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val latch = java.util.concurrent.CountDownLatch(1)
        ScheduledSender.runAsync(applicationContext) { latch.countDown() }
        latch.await(60, TimeUnit.SECONDS)
        return Result.success()
    }

    companion object {
        const val TAG = "doryotze-scheduler-tick"
        fun enqueuePeriodic(context: Context) {
            try {
                val req = PeriodicWorkRequestBuilder<DorYotzeWorker>(15, TimeUnit.MINUTES)
                    .addTag(TAG).build()
                WorkManager.getInstance(context).enqueueUniquePeriodicWork(TAG, ExistingPeriodicWorkPolicy.KEEP, req)
            } catch (_: Exception) { }
        }
    }
}
