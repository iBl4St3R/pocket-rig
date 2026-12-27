package pl.pocketrig

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Wakeup: pilnuje w tle wybranego agenta, także przy zgaszonym ekranie, i dzwoni, gdy skończy pracę. */
class WakeService : Service() {
    private val main = Handler(Looper.getMainLooper())
    private val notes by lazy { getSystemService(NotificationManager::class.java) }
    private var link: Link? = null
    private var id = ""
    private var name = ""
    private var worked = false // agent pracował i jeszcze o tym nie dzwoniliśmy
    private var player: MediaPlayer? = null
    private var cpu: PowerManager.WakeLock? = null
    private var wifi: WifiManager.WifiLock? = null
    private val lostLong = Runnable { // nie wiadomo, co z agentem: bez dzwonienia, bo to może być zwykłe wyjście z domu
        hold(false)
        notes.notify(LOST, note(ALARMS, "Brak połączenia z komputerem", "Nie wiem, czy $name skończył. Zadzwonię, gdy połączenie wróci.").setAutoCancel(true).build())
    }

    override fun onBind(intent: Intent?) = null
    override fun onCreate() {
        notes.createNotificationChannel(NotificationChannel(STATUS, "Wakeup włączony", NotificationManager.IMPORTANCE_LOW))
        notes.createNotificationChannel(NotificationChannel(ALARMS, "Budzik Wakeup", NotificationManager.IMPORTANCE_HIGH).apply { setSound(null, null); enableVibration(false) }) // dźwięk gra usługa
    }
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        show("Czekam, aż agent zacznie pracę")
        if (intent?.action == ACCEPT) { quiet(); if (id.isEmpty()) stopSelf() else show(); return START_REDELIVER_INTENT }
        val next = intent?.getStringExtra("id").orEmpty()
        if (next.isEmpty()) { stopSelf(); return START_NOT_STICKY }
        name = intent?.getStringExtra("name").orEmpty().ifEmpty { "agent" }
        if (next != id) {
            id = next; worked = false; hold(false); main.removeCallbacks(lostLong); link?.stop()
            link = Link(this, ::state, ::receive, { _, _ -> }, { "/wake?id=$id&worked=${if (worked) 1 else 0}" }).also { it.start() }
        }
        show()
        return START_REDELIVER_INTENT
    }
    override fun onDestroy() { main.removeCallbacksAndMessages(null); link?.stop(); main.removeCallbacksAndMessages(null); hold(false); quiet(); notes.cancel(LOST) }

    private var online = false
    private fun state(on: Boolean) {
        if (on) { main.removeCallbacks(lostLong); notes.cancel(LOST); if (worked) hold(true) } else if (online && worked) main.postDelayed(lostLong, 5 * 60_000L)
        online = on; show()
    }
    private fun receive(m: org.json.JSONObject) {
        if (m.optString("type") != "wake") return
        m.optString("name").let { if (it.isNotEmpty()) name = it }
        when (m.getString("state")) {
            "busy" -> { worked = true; hold(true) }
            "done" -> { worked = false; ring(if (m.optBoolean("closed")) "$name pracował, ale jego terminal został zamknięty." else "$name pracował i już skończył."); hold(false) }
        }
        show()
    }
    /** Procesor i Wi-Fi nie zasypiają tylko wtedy, gdy agent pracuje. */
    @Suppress("DEPRECATION") private fun hold(on: Boolean) {
        if (on == (cpu != null)) return
        if (on) {
            cpu = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "pocketrig:wake").apply { acquire(12 * 60 * 60_000L) }
            wifi = (applicationContext.getSystemService(WIFI_SERVICE) as WifiManager).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "pocketrig:wake").apply { acquire() }
        } else { cpu?.let { if (it.isHeld) it.release() }; wifi?.let { if (it.isHeld) it.release() }; cpu = null; wifi = null }
    }

    private fun open(target: Class<*>) = PendingIntent.getActivity(this, 0, Intent(this, target).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    private fun note(channel: String, title: String, text: String) = Notification.Builder(this, channel).setSmallIcon(R.drawable.ic_bolt).setContentTitle(title).setContentText(text).setContentIntent(open(MainActivity::class.java))
    private fun show(text: String = when { !online -> "Łączę z komputerem…"; worked -> "$name pracuje. Zadzwonię, gdy skończy."; else -> "$name teraz nie pracuje. Zadzwonię po jego następnej pracy." }) {
        val n = note(STATUS, "Wakeup włączony", text).setOngoing(true).build()
        if (Build.VERSION.SDK_INT >= 34) startForeground(RUNNING, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE) else startForeground(RUNNING, n)
    }

    private fun ring(text: String) {
        ringing = text
        val screen = Intent(this, AlarmActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        notes.notify(ALARM, note(ALARMS, "Wakeup", text).setCategory(Notification.CATEGORY_ALARM).setOngoing(true).setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentIntent(open(AlarmActivity::class.java)).setFullScreenIntent(open(AlarmActivity::class.java), true)
            .addAction(Notification.Action.Builder(null, "Wyłącz budzik", PendingIntent.getService(this, 1, accept(this), PendingIntent.FLAG_IMMUTABLE)).build()).build())
        runCatching { startActivity(screen) } // przy otwartej apce od razu; w tle Android i tak pokaże ekran z powiadomienia
        if (player == null) player = listOf(RingtoneManager.TYPE_ALARM, RingtoneManager.TYPE_RINGTONE, RingtoneManager.TYPE_NOTIFICATION).mapNotNull { RingtoneManager.getActualDefaultRingtoneUri(this, it) ?: RingtoneManager.getDefaultUri(it) }.firstNotNullOfOrNull(::play)
        @Suppress("DEPRECATION") getSystemService(Vibrator::class.java).vibrate(VibrationEffect.createWaveform(longArrayOf(0, 800, 600), 0), AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
    }
    /** Kanał alarmu: gra także przy wyciszonym dzwonku i mediach. */
    private fun play(uri: Uri): MediaPlayer? {
        val p = MediaPlayer()
        return runCatching {
            p.setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
            p.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK)
            p.setDataSource(this, uri); p.isLooping = true; p.prepare(); p.start(); p
        }.getOrElse { p.release(); null }
    }
    private fun quiet() { ringing = null; player?.release(); player = null; getSystemService(Vibrator::class.java).cancel(); notes.cancel(ALARM) }

    companion object {
        private const val STATUS = "wake_status"; private const val ALARMS = "wake_alarm"
        private const val RUNNING = 1; private const val ALARM = 2; private const val LOST = 3
        private const val ACCEPT = "accept"
        /** Tekst dzwoniącego budzika; null = cisza */
        var ringing by mutableStateOf<String?>(null)
        fun accept(c: Context): Intent = Intent(c, WakeService::class.java).setAction(ACCEPT)
        fun watch(c: Context, id: String, name: String) { runCatching { c.startForegroundService(Intent(c, WakeService::class.java).putExtra("id", id).putExtra("name", name)) } }
        fun stop(c: Context) { c.stopService(Intent(c, WakeService::class.java)) }
    }
}

/** Budzik na cały ekran, także nad blokadą. Zamyka go tylko przycisk. */
class AlarmActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true) }
        else @Suppress("DEPRECATION") window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        setContent {
            BackHandler {}
            val text = WakeService.ringing
            androidx.compose.runtime.LaunchedEffect(text) { if (text == null) finish() }
            Column(Modifier.fillMaxSize().background(Color(0xFF0F1418)).safeDrawingPadding().padding(28.dp), Arrangement.spacedBy(28.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) {
                Text("⏰", fontSize = 90.sp)
                Text(text.orEmpty(), color = Color.White, fontSize = 28.sp, lineHeight = 36.sp, textAlign = TextAlign.Center)
                Button({ startService(WakeService.accept(this@AlarmActivity)) }, Modifier.fillMaxWidth().height(130.dp), shape = RoundedCornerShape(24.dp), colors = ButtonDefaults.buttonColors(Color(0xFF5BE0B3), Color(0xFF0F1418))) { Text("OK, wyłącz", fontSize = 30.sp) }
            }
        }
    }
}
