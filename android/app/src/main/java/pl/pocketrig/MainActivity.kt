package pl.pocketrig

import androidx.compose.foundation.border
import android.widget.Toast
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.res.imageResource
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.input.pointer.changedToUp
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.gestures.drag
import androidx.compose.foundation.gestures.awaitLongPressOrCancellation
import kotlinx.coroutines.delay
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.runtime.snapshots.SnapshotStateList
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import kotlinx.coroutines.launch
import org.json.JSONArray
import androidx.compose.foundation.interaction.MutableInteractionSource
import android.view.WindowManager
import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Bundle
import android.util.Base64
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import org.json.JSONObject

private var themeBlue by mutableStateOf(true)
private val Good = Color(0xFF5BE0B3) // stany: wolny, włączone, za darmo. Zielone w każdym motywie
private val Accent get() = if (themeBlue) Color(0xFF5CC8FF) else Good
private val Deep get() = if (themeBlue) Color(0xFF1B4B78) else Color(0xFF1F5C4B)
private val Held get() = if (themeBlue) Color(0xFF3574A8) else Color(0xFF3A7D69)
private val Bg = Color(0xFF0F1418)
private val Card = Color(0xFF1C242A)
private val Warn = Color(0xFFFFB454)

class Entry(val mine: Boolean, val text: String = "", val image: Bitmap? = null, val at: Long = System.currentTimeMillis()) {
    val id = java.util.UUID.randomUUID().toString()
    var state by mutableStateOf("") // sending, received, delivered, failed, unknown
}
/** Makro w panelu. page: strona panelu, od zera. */
data class Macro(val name: String, val say: String, val page: Int = 0, val id: String = java.util.UUID.randomUUID().toString())
private const val MAX_PAGES = 20
private const val EDIT_HOLD_MS = 5000L
class Approval(val id: String, val title: String, val note: String, val detail: String)

class MainActivity : ComponentActivity() {
    private lateinit var link: Link
    private lateinit var voice: Voice
    private val prefs by lazy { getSharedPreferences("ui", MODE_PRIVATE) }

    // Każda karta ma własny czat: "" = asystent, poza tym identyfikator sesji agenta
    private class Agent(val id: String, val name: String, val folder: String, val status: String)
    private var tab by mutableStateOf("")
    private val logs = HashMap<String, SnapshotStateList<Entry>>()
    private fun logOf(id: String) = logs.getOrPut(id) { mutableStateListOf() }
    private val log get() = logOf(tab)
    private val shown = HashMap<String, HashSet<Long>>() // czasy wypowiedzi agenta, które są już w czacie karty
    private val since = HashMap<String, Long>() // koniec pierwszej historii karty: starszych już nie dokładamy
    private val unread = mutableStateListOf<String>()
    private val busy = mutableStateMapOf<String, String>()
    private val streams = mutableStateMapOf<String, String>()
    private val approvals = mutableStateListOf<Approval>()
    private var paired by mutableStateOf(false)
    private var online by mutableStateOf(false)
    private var pairInfo by mutableStateOf<String?>(null)
    private var listening by mutableStateOf(false)
    private var controlled by mutableStateOf(false)
    private var pilot by mutableStateOf(false)
    private var dictating by mutableStateOf("")
    private var typed by mutableStateOf("")
    private var preview by mutableStateOf<Bitmap?>(null)
    private var agent by mutableStateOf("")
    private val agents = mutableStateListOf<Agent>()
    private var heard by mutableStateOf("")
    private val stream get() = streams[tab].orEmpty()
    private var working: String?
        get() = busy[tab]
        set(v) { if (v == null) busy.remove(tab) else busy[tab] = v }
    private var stats by mutableStateOf<JSONObject?>(null)
    private var usage by mutableStateOf<JSONObject?>(null)
    private var serverVersion by mutableStateOf("") // pusta = serwer sprzed 1.1.0 albo brak połączenia
    private val appVersion by lazy { packageManager.getPackageInfo(packageName, 0).versionName ?: "?" }
    private var model by mutableStateOf("haiku")
    private var readAloud by mutableStateOf(true)
    private var mirrorSound by mutableStateOf(false) // dźwięk telefonu na komputerze zamiast w telefonie
    private var mirror by mutableStateOf(false) // lustro telefonu otwarte na komputerze
    private var wake by mutableStateOf(false) // budzik, gdy agent z otwartej karty skończy pracę
    private var live by mutableStateOf(false) // relacja na żywo z pracy agenta
    private var memory by mutableStateOf<Int?>(null) // zapełnienie pamięci asystenta w procentach
    private class Pick(val title: String, val action: String, val items: List<String>)
    private var pick by mutableStateOf<Pick?>(null)
    private var voiceText by mutableStateOf(false)
    private var english by mutableStateOf(false)
    private val drawer = DrawerState(DrawerValue.Closed)
    private val rightDrawer = DrawerState(DrawerValue.Closed)
    private suspend fun closePanels() { drawer.close(); rightDrawer.close() }
    private var silences = 0
    private val shortcuts = mutableStateListOf<Macro>()
    private val free = mutableStateMapOf<String, Boolean>() // polecenie makra: czy program wykona je bez AI
    private val does = mutableStateMapOf<String, String>()
    /** Zielona kropka: makro bez AI, pomarańczowa: z AI. Bez kropki, dopóki komputer nie sprawdził. */
    private fun dotOf(m: Macro) = free[m.say]?.let { if (it) Good else Warn }
    private fun checkMacros() { (shortcuts + rightShortcuts).forEach { command("macro_check", "text" to it.say) } }
    private val rightShortcuts = mutableStateListOf<Macro>()
    private class Edit(val list: SnapshotStateList<Macro>, val old: Macro?, val page: Int)
    private var editing by mutableStateOf<Edit?>(null)
    private var pageForAi = 0 // strona, na której trafi makro ułożone przez AI
    private var keepOn by mutableStateOf(false)
    private var manualMic by mutableStateOf(false) // true: cisza nie kończy słuchania, tylko dotknięcie mikrofonu
    private var allowControl by mutableStateOf<Boolean?>(null) // null = PC jeszcze nie podał stanu
    private var allowWrite by mutableStateOf<Boolean?>(null)
    private var zoomed by mutableStateOf<Bitmap?>(null)
    // Podgląd monitora na żywo
    private var watching by mutableStateOf<Int?>(null)
    private var watchId = 0 // odróżnia klatki bieżącego podglądu od spóźnionych z poprzedniego
    private var frame by mutableStateOf<Bitmap?>(null)
    private var screens by mutableIntStateOf(0)
    private var watchError by mutableStateOf("")
    private var turns by mutableIntStateOf(0) // obrót podglądu, co 90 stopni
    private fun watch(screen: Int?) {
        if (screen != watching) frame = null // po powrocie połączenia zostaje ostatni obraz
        watching = screen; watchError = ""; watchId = (watchId + 1) % 256
        command("watch", "screen" to (screen ?: 0), "id" to watchId)
    }
    private fun showFrame(id: Int, image: Bitmap?) {
        if (id != watchId || watching == null) return
        if (image != null) frame = image
        command("watch_ok", "id" to id)
    }

    private val scanner = registerForActivityResult(ScanContract()) { result ->
        result.contents?.let { code ->
            pairInfo = "Łączę…"
            link.pair(code) { error -> pairInfo = error; if (error == null) { paired = true; link.start() } }
        }
    }
    private val micPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        if (ok) startListening() else add(Entry(false, "Bez zgody na mikrofon możesz tylko pisać."))
    }

    private val notePermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        if (ok) switchWake(true) else add(Entry(false, "Bez zgody na powiadomienia budzik nie pokaże się na zablokowanym ekranie. Włącz ją w ustawieniach aplikacji."))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(SystemBarStyle.dark(0), SystemBarStyle.dark(0))
        model = prefs.getString("model", "haiku")!!
        readAloud = prefs.getBoolean("aloud", true); live = prefs.getBoolean("live", false)
        wake = prefs.getBoolean("wake", false); keepOn = prefs.getBoolean("keepOn", false); turns = prefs.getInt("turns", 0)
        manualMic = prefs.getBoolean("manualMic", false)
        themeBlue = prefs.getBoolean("themeBlue", true)
        if (!loadShortcuts("shortcuts", shortcuts)) shortcuts.addAll(listOf("Głos na tekst" to "uruchom głos na tekst", "PL → angielski" to "uruchom głos na angielski", "Discord" to "otwórz discorda", "Bugi IAC" to "wejdź na nexusa do import any car w sekcję bugów").map { Macro(it.first, it.second) })
        loadShortcuts("shortcutsRight", rightShortcuts)
        link = Link(this, { online = it; if (it && pilot) refreshPreview(); if (it) watching?.let(::watch); if (!it) { mirror = false; stopVoiceText(); controlled = false; allowControl = null; allowWrite = null; busy.clear(); streams.clear(); approvals.clear() } }, ::receive, ::showFrame)
        voice = Voice(this, { heard = it }) { text, error ->
            listening = false; heard = ""
            if (voiceText) voiceResult(text, error)
            else if (!text.isNullOrBlank()) say(text) else if (error != null) add(Entry(false, error))
        }
        paired = link.paired
        setContent { MaterialTheme(darkColorScheme(primary = Accent, onPrimary = Bg, background = Bg, surface = Card, surfaceContainerHigh = Card)) { Screen() } }
    }
    override fun onStart() { super.onStart(); link.start() }
    override fun onStop() { super.onStop(); stopVoiceText(); voice.cancel(); listening = false; link.stop() }
    override fun onDestroy() { voice.close(); super.onDestroy() }

    private fun add(e: Entry, to: String = tab) {
        val log = logOf(to)
        if (to != tab && to !in unread) unread.add(to)
        log.add(e)
        while (log.size > 200) log.removeAt(0)
        // Zrzuty są duże, więc w pamięci zostaje ostatnich 10
        log.filter { it.image != null }.dropLast(10).forEach { old -> log[log.indexOf(old)] = Entry(false, "(starszy zrzut usunięty)") }
    }
    /** Wypowiedź agenta z komputera. at = 0: serwer nie podał czasu. */
    private fun addAgent(text: String, at: Long, to: String) { if (at == 0L || shown.getOrPut(to) { HashSet() }.add(at)) add(Entry(false, text), to) }
    /** Pierwsza historia wypełnia pusty czat, a każda następna dokłada to, co agent napisał, gdy karta albo apka była zamknięta. */
    private fun addHistory(items: JSONArray, to: String) {
        val log = logOf(to); val seen = shown.getOrPut(to) { HashSet() }
        val first = log.isEmpty(); val from = since[to] ?: 0L
        var missed: String? = null
        for (i in 0 until items.length()) {
            val it = items.getJSONObject(i); val at = it.optLong("at"); val mine = it.getBoolean("mine")
            if (!first && (at <= from || it.optBoolean("phone"))) continue
            if (at != 0L && !seen.add(at)) continue
            val e = Entry(mine, it.getString("text"), at = if (at == 0L) System.currentTimeMillis() else at)
            if (first) log.add(e) else { log.add(log.indexOfLast { old -> old.at <= at } + 1, e); if (!mine) missed = e.text }
        }
        if (to !in since) since[to] = seen.maxOrNull() ?: 0L
        while (log.size > 200) log.removeAt(0)
        if (live && readAloud && !listening && !voiceText) missed?.let { voice.speakLive(it, false, false) } // tylko najnowsza
    }
    private fun command(type: String, vararg extra: Pair<String, Any>) =
        link.send(JSONObject().put("type", type).apply { extra.forEach { put(it.first, it.second) } })

    private fun setAloud(on: Boolean) { readAloud = on; prefs.edit().putBoolean("aloud", on).apply(); if (!on) voice.hush() }
    private fun switchWake(on: Boolean) {
        if (on && android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) { notePermission.launch(Manifest.permission.POST_NOTIFICATIONS); return }
        wake = on; prefs.edit().putBoolean("wake", on).apply(); syncWake()
        if (on && android.os.Build.VERSION.SDK_INT >= 34 && !getSystemService(android.app.NotificationManager::class.java).canUseFullScreenIntent()) {
            Toast.makeText(this, "Zezwól na powiadomienia pełnoekranowe, żeby budzik pokazał się na zablokowanym ekranie", Toast.LENGTH_LONG).show()
            runCatching { startActivity(android.content.Intent(android.provider.Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, android.net.Uri.parse("package:$packageName"))) }
        }
    }
    /** Budzik pilnuje agenta z otwartej karty. Asystent nie jest sesją, więc na jego karcie nie ma kogo pilnować. */
    private fun syncWake() { if (wake && tab.isNotEmpty()) WakeService.watch(this, tab, agents.find { it.id == tab }?.folder?.ifEmpty { null } ?: agent) else WakeService.stop(this) }
    private fun switchLive(on: Boolean) { live = on; prefs.edit().putBoolean("live", on).apply(); command("live", "on" to on); if (on) setAloud(true) else voice.hush() }
    private fun say(text: String, type: String = "say") {
        voice.hush()
        if (Voice.isQuiet(text)) return
        if (pilot) { if (!command("dictate", "text" to text)) typed = "Brak połączenia z PC."; return }
        val entry = Entry(true, text)
        add(entry)
        Regex("^(włącz|wyłącz) (czytanie|lektora)( na głos)?[.!]?$", RegexOption.IGNORE_CASE).find(text.trim())?.let {
            setAloud(it.groupValues[1].equals("włącz", true)); add(Entry(false, if (readAloud) "Czytam na głos." else "Nie czytam na głos.")); return
        }
        if (command(type, "id" to entry.id, "text" to text, "model" to model)) {
            working = if (dictating.isEmpty()) "myślę" else "wpisuję"
            entry.state = "sending"
            window.decorView.postDelayed({ if (entry.state == "sending") entry.state = "unknown" }, 6000)
        } else { entry.state = "failed"; add(Entry(false, "Brak połączenia z PC.")) }
    }
    /** Głos na tekst: słucha w kółko i wpisuje w miejsce kursora na PC, aż do anulowania. */
    private fun startVoiceText() { voiceText = true; silences = 0; typed = ""; voice.hush(); if (!listening) micTapped() }
    private fun stopVoiceText() {
        if (!voiceText) return
        voiceText = false; listening = false; heard = ""; working = null
        voice.cancel()
        command("voice_mode", "on" to false)
    }
    private fun voiceResult(text: String?, error: String?) {
        if (!text.isNullOrBlank()) { silences = 0; if (!command("voice_text", "text" to text)) { typed = "Brak połączenia z PC."; return } }
        else if (error != "Nic nie usłyszałem") { typed = error ?: ""; return }
        else if (++silences >= 4) return // dłuższa cisza: czeka na dotknięcie, zamiast piszczeć w nieskończoność
        window.decorView.postDelayed({ if (voiceText && !listening) startListening() }, 150)
    }
    private fun startListening() { heard = ""; listening = true; voice.listen(manualMic && !voiceText) }
    private fun micTapped() {
        if (listening) voice.finish()
        else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) startListening()
        else micPermission.launch(Manifest.permission.RECORD_AUDIO)
    }

    private val previewLater = Runnable { if (pilot) command("preview") }
    private fun refreshPreview(delay: Long = 150) { window.decorView.removeCallbacks(previewLater); window.decorView.postDelayed(previewLater, delay) }

    private fun receive(m: JSONObject) {
        val to = m.optString("tab", tab) // której karty dotyczy
        when (m.getString("type")) {
            "hello" -> { serverVersion = m.optString("version"); if (m.optBoolean("busy")) working = "pracuję"; checkMacros(); command("live", "on" to live) }
            "live" -> {
                val text = m.getString("text")
                if (m.optBoolean("final")) busy.remove(to) else busy[to] = if (m.optBoolean("step")) text else "agent pracuje"
                if (!m.optBoolean("step")) addAgent(text, m.optLong("at"), to)
                if (live && readAloud && !listening && !voiceText) voice.speakLive(text, m.optBoolean("english"), m.optBoolean("step"))
            }
            "mode" -> { agent = m.getString("name"); tab = m.optString("id"); unread.remove(tab); syncWake() }
            "history" -> addHistory(m.getJSONArray("items"), to)
            "agents" -> {
                val worked = agents.filter { it.status == "busy" }.map { it.id }
                agents.clear(); val l = m.getJSONArray("list"); for (i in 0 until l.length()) l.getJSONObject(i).let { agents.add(Agent(it.getString("id"), it.optString("name"), it.optString("folder"), it.optString("status"))) }
                // Skończył pracę, także zleconą na komputerze: gasimy "pracuje" i zostawiamy znaczek na karcie
                agents.filter { it.id in worked && it.status != "busy" }.forEach { busy.remove(it.id); if (it.id != tab && it.id !in unread) unread.add(it.id) }
            }
            "memory" -> memory = m.getInt("percent")
            "pick" -> { working = null; val l = m.getJSONArray("items"); pick = Pick(m.getString("title"), m.getString("action"), List(l.length()) { l.getString(it) }) }
            "macro_add" -> {
                val same = shortcuts.indexOfFirst { it.name.equals(m.getString("name"), true) }
                val item = Macro(m.getString("name"), m.getString("text"), if (same < 0) pageForAi else shortcuts[same].page)
                if (same < 0) shortcuts.add(item) else shortcuts[same] = item
                pageForAi = 0; saveShortcuts(); command("macro_check", "text" to item.say)
            }
            "macro_info" -> { free[m.getString("text")] = m.getBoolean("free"); does[m.getString("text")] = m.optString("does") }
            "mirror" -> { mirror = m.getBoolean("on"); mirrorSound = m.optBoolean("sound") }
            "limits" -> { allowControl = m.getBoolean("control"); allowWrite = m.getBoolean("write") }
            "control" -> controlled = m.getBoolean("on")
            "voice_mode" -> if (m.getBoolean("on")) { working = null; english = m.optBoolean("english"); startVoiceText() } else if (voiceText) stopVoiceText()
            "dictation" -> dictating = m.getString("title")
            "typed" -> {
                working = null; typed = m.getString("text") + "  →  " + m.getString("title")
                if (pilot) refreshPreview() else if (!voiceText) add(Entry(false, typed))
            }
            "preview" -> { val b = Base64.decode(m.getString("data"), Base64.DEFAULT); preview = BitmapFactory.decodeByteArray(b, 0, b.size); if (pilot) refreshPreview(350) }
            "watch" -> if (m.getInt("id") == watchId) { screens = m.getInt("screens"); watchError = m.getString("error") }
            "receipt" -> logs.values.firstNotNullOfOrNull { l -> l.find { it.id == m.getString("id") } }?.let { it.state = m.getString("state"); if (it.state == "failed") working = null }
            "sent" -> busy[to] = "agent pracuje"
            "stats" -> stats = m
            "usage" -> usage = m.getJSONObject("usage")
            "delta" -> streams[to] = streams[to].orEmpty() + m.getString("text")
            "delta_reset" -> streams.remove(to)
            "working" -> busy[to] = when (m.getString("tool")) {
                "screenshot" -> "robię zrzut"; "look", "read_window" -> "patrzę na ekran"; "click_at", "control_type", "control_key", "scroll_at", "control" -> "steruję komputerem"; "list_agents", "agent_activity" -> "sprawdzam agentów"; "WebSearch" -> "szukam w sieci"; "save_macro" -> "układam makro"
                "Bash", "PowerShell" -> "wykonuję polecenie"; "Edit", "Write" -> "zmieniam plik"; "Read", "Grep", "Glob" -> "czytam pliki"; else -> "pracuję"
            }
            "reply" -> {
                streams.remove(to); busy.remove(to)
                val text = m.getString("text")
                if (pilot || voiceText) typed = text
                addAgent(text, m.optLong("at"), to)
                if (m.optBoolean("speak") && readAloud && !listening && !voiceText) if (m.optBoolean("queue")) voice.speakLive(text, false, false) else voice.speak(m.optString("from").let { if (it.isEmpty()) text else "$it: $text" })
            }
            "image" -> {
                val bytes = Base64.decode(m.getString("data"), Base64.DEFAULT)
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.let { add(Entry(false, image = it), to) }
            }
            "approval" -> {
                approvals.add(Approval(m.getString("id"), m.getString("title"), m.optString("note"), m.getString("detail")))
                if (readAloud && !listening) voice.speak("Potrzebuję zgody. " + m.optString("note"))
            }
            "approval_closed" -> approvals.removeAll { it.id == m.getString("id") }
        }
    }

    /** Postać z tła terminala, delikatnie za rozmową. Obraz jest czarny poza postacią, więc dodawanie światła nie zostawia ramki. */
    @Composable private fun Modifier.figure(): Modifier {
        val image = ImageBitmap.imageResource(R.drawable.tlo_postac)
        return drawBehind {
            val w = minOf(size.width, size.height * 0.6f)
            val h = w * image.height / image.width
            val top = (size.height - h) * 0.55f
            drawImage(image, dstOffset = IntOffset(((size.width - w) / 2).toInt(), top.toInt()), dstSize = IntSize(w.toInt(), h.toInt()), alpha = 0.42f, blendMode = BlendMode.Plus)
        }
    }

    @Composable private fun Screen() {
        if (paired) {
            val scope = rememberCoroutineScope()
            val rtl = LocalLayoutDirection provides LayoutDirection.Rtl
            val ltr = LocalLayoutDirection provides LayoutDirection.Ltr
            // Material zna tylko panel od początku wiersza, więc prawy powstaje przez odwrócenie kierunku układu.
            // Otwieranie palcem obsługujemy sami, bo dwa zagnieżdżone panele zabierałyby sobie gest.
            ModalNavigationDrawer({ LeftPanel() }, drawerState = drawer, gesturesEnabled = drawer.isOpen) {
                CompositionLocalProvider(rtl) {
                    ModalNavigationDrawer({ CompositionLocalProvider(ltr) { RightPanel() } }, drawerState = rightDrawer, gesturesEnabled = rightDrawer.isOpen) {
                        CompositionLocalProvider(ltr) {
                            Box(Modifier.fillMaxSize().background(Bg).then(if (pilot) Modifier else Modifier.figure()).pointerInput(pilot) {
                                if (pilot) return@pointerInput // gładzik potrzebuje przesuwania palcem
                                var total = 0f
                                detectHorizontalDragGestures(onDragStart = { total = 0f }, onDragEnd = {
                                    if (total > 56.dp.toPx()) scope.launch { drawer.open() } else if (total < -56.dp.toPx()) scope.launch { rightDrawer.open() }
                                }) { _, dx -> total += dx }
                            }.safeDrawingPadding()) { Chat() }
                        }
                    }
                }
            }
            LaunchedEffect(controlled, voiceText) { if (controlled || voiceText) closePanels() } // nie mogą zasłaniać STOP
        } else Box(Modifier.fillMaxSize().background(Bg).safeDrawingPadding()) { Pairing() }
        watching?.let { LiveScreen(it) }
        if (voiceText) VoiceTextCard()
        pick?.let { PickList(it) }
        editing?.let { ShortcutDialog(it) }
        approvals.firstOrNull()?.let { ApprovalDialog(it) }
        zoomed?.let { Zoom(it) }
    }

    /** Lista do wyboru na cały ekran, np. repozytoria: ostatnio używane u góry. */
    @Composable private fun PickList(p: Pick) {
        BackHandler { pick = null }
        var filter by remember(p) { mutableStateOf("") }
        Column(Modifier.fillMaxSize().background(Bg).clickable(remember { MutableInteractionSource() }, null) {}.safeDrawingPadding().padding(14.dp), Arrangement.spacedBy(10.dp)) {
            Text(p.title, color = Accent, fontSize = 24.sp)
            OutlinedTextField(filter, { filter = it }, Modifier.fillMaxWidth(), placeholder = { Text("Szukaj…") }, singleLine = true, shape = RoundedCornerShape(16.dp))
            LazyColumn(Modifier.weight(1f).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(p.items.filter { it.contains(filter.trim(), true) }) { name ->
                    Row(Modifier.fillMaxWidth().height(68.dp).clip(RoundedCornerShape(16.dp)).background(green).clickable { if (command(p.action, "name" to name)) pick = null else add(Entry(false, "Brak połączenia z PC.")) }.padding(horizontal = 18.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text("📁", fontSize = 26.sp); Spacer(Modifier.width(14.dp))
                        Text(name, color = Color.White, fontSize = 18.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
            Button({ pick = null }, Modifier.fillMaxWidth().height(60.dp), shape = RoundedCornerShape(16.dp), colors = ButtonDefaults.buttonColors(Card, Color.White)) { Text("Zamknij listę", fontSize = 17.sp) }
        }
    }
    @Composable private fun VoiceTextCard() = Box(Modifier.fillMaxSize().background(Color(0xCC000000)).clickable(remember { MutableInteractionSource() }, null) {}.safeDrawingPadding().padding(20.dp), Alignment.Center) {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(Card).padding(20.dp), Arrangement.spacedBy(14.dp), Alignment.CenterHorizontally) {
            Text(if (english) "Głos na angielski" else "Głos na tekst", color = Accent, fontSize = 26.sp)
            Text(if (listening) (if (english) "Mów po polsku. Wpisuję po angielsku tam, gdzie jest kursor." else "Mów. Wpisuję tam, gdzie jest kursor na komputerze.") else "Nie słucham.", color = Color.White, textAlign = TextAlign.Center)
            Text(heard.ifEmpty { typed }, Modifier.heightIn(min = 60.dp, max = 180.dp).verticalScroll(rememberScrollState()), if (heard.isEmpty()) Color.Gray else Color.White, textAlign = TextAlign.Center)
            if (!listening) Button({ silences = 0; micTapped() }, Modifier.fillMaxWidth().height(56.dp)) { Text("Mów dalej") }
            Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp)) {
                OutlinedButton({ command("voice_text", "text" to "skasuj") }, Modifier.weight(1f).height(56.dp)) { Text("Skasuj ostatnie", maxLines = 1) }
                OutlinedButton({ command("key", "key" to "enter") }, Modifier.weight(1f).height(56.dp)) { Text("Enter") }
            }
            Button(::stopVoiceText, Modifier.fillMaxWidth().height(110.dp), shape = RoundedCornerShape(20.dp), colors = ButtonDefaults.buttonColors(Color(0xFFC62828), Color.White)) { Text("ANULUJ", fontSize = 32.sp) }
        }
    }

    @Composable private fun Pairing() = Column(Modifier.fillMaxSize().padding(32.dp), Arrangement.Center, Alignment.CenterHorizontally) {
        Text("Pocket Rig", color = Accent, fontSize = 32.sp)
        Spacer(Modifier.height(16.dp))
        Text("Na komputerze uruchom paruj.bat, a potem zeskanuj kod QR.", color = Color.White, textAlign = TextAlign.Center)
        Spacer(Modifier.height(24.dp))
        Button({ scanner.launch(ScanOptions().setDesiredBarcodeFormats(ScanOptions.QR_CODE).setBeepEnabled(false).setOrientationLocked(false).setPrompt("Zeskanuj kod z ekranu PC")) }) { Text("Skanuj kod") }
        pairInfo?.let { Spacer(Modifier.height(16.dp)); Text(it, color = Warn, textAlign = TextAlign.Center) }
    }

    @Composable private fun Chat() = Column(Modifier.fillMaxSize().padding(horizontal = 12.dp)) {
        Header()
        Tabs()
        Switches()
        if (controlled) Button({ command("stop") }, Modifier.fillMaxWidth().height(120.dp), shape = RoundedCornerShape(20.dp), colors = ButtonDefaults.buttonColors(Color(0xFFC62828), Color.White)) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) { Text("STOP", fontSize = 36.sp); Text("AI steruje komputerem", fontSize = 14.sp) }
        }
        if (dictating.isNotEmpty()) Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color(0xFF5C3A1F)).padding(start = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Dyktujesz do: $dictating", Modifier.weight(1f), Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
            TextButton({ command("dictation_off") }) { Text("Koniec") }
        }
        val state = rememberLazyListState()
        val extra = if (stream.isNotEmpty() || working != null || heard.isNotEmpty()) 1 else 0
        LaunchedEffect(log.size, extra, stream.length / 40) { if (log.size + extra > 0) state.animateScrollToItem(log.size + extra - 1, 10_000) }
        if (pilot) Pilot(Modifier.weight(1f)) else LazyColumn(Modifier.weight(1f).fillMaxWidth(), state, verticalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(vertical = 8.dp)) {
            items(log) { Bubble(it) }
            if (extra == 1) item { Bubble(if (heard.isNotEmpty()) Entry(true, "$heard…") else Entry(false, stream.ifEmpty { "$working…" })) }
        }
        if (pilot) Button({ pilot = false }, Modifier.fillMaxWidth().padding(top = 6.dp).height(52.dp), shape = RoundedCornerShape(14.dp), colors = ButtonDefaults.buttonColors(Color(0xFF5C3A1F), Color.White)) { Text("✕  Zamknij Pilota", fontSize = 16.sp) }
        Input()
    }

    /** Bezpośrednie sterowanie: podgląd aktywnego okna, gładzik i klawisze. */
    @Composable private fun Key(click: () -> Unit, label: String) = Box(Modifier.height(54.dp).widthIn(min = 64.dp).clip(RoundedCornerShape(12.dp)).background(Card).clickable { click() }.padding(horizontal = 16.dp), Alignment.Center) { Text(label, color = Color.White, fontSize = 17.sp) }
    @Composable private fun Pilot(modifier: Modifier) = Column(modifier.fillMaxWidth().padding(vertical = 8.dp), Arrangement.spacedBy(8.dp)) {
        Box(Modifier.fillMaxWidth().weight(1f).clip(RoundedCornerShape(12.dp)).background(Card).clickable { preview?.let { zoomed = it } }, Alignment.Center) {
            preview?.let { Image(it.asImageBitmap(), "Aktywne okno", Modifier.fillMaxSize(), contentScale = ContentScale.Fit) } ?: Text("Podgląd okna", color = Color.Gray)
        }
        if (typed.isNotEmpty()) Text(typed, color = Accent, fontSize = 13.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Box(Modifier.fillMaxWidth().weight(1f).clip(RoundedCornerShape(12.dp)).background(Color(0xFF26313A)).pointerInput(Unit) {
            awaitEachGesture {
                val down = awaitFirstDown()
                var moved = 0f; var fingers = 1; var x = 0f; var y = 0f; var wheel = 0f; var time = down.uptimeMillis
                do {
                    val event = awaitPointerEvent()
                    val pressed = event.changes.filter { it.pressed }
                    fingers = maxOf(fingers, pressed.size)
                    time = event.changes.first().uptimeMillis
                    val d = pressed.firstOrNull()?.positionChange() ?: Offset.Zero
                    moved += d.getDistance()
                    if (moved > viewConfiguration.touchSlop) {
                        if (fingers > 1) { wheel += d.y; val n = (wheel / 40).toInt(); if (n != 0) { command("scroll", "n" to n); wheel -= n * 40 } }
                        else { x += d.x * 1.3f; y += d.y * 1.3f; val dx = x.toInt(); val dy = y.toInt(); if (dx != 0 || dy != 0) { command("move", "dx" to dx, "dy" to dy); x -= dx; y -= dy } }
                    }
                    event.changes.forEach { it.consume() }
                } while (event.changes.any { it.pressed })
                if (moved <= viewConfiguration.touchSlop && time - down.uptimeMillis < 400) { command("click", "button" to if (fingers > 1) "right" else "left"); refreshPreview() }
            }
        }, Alignment.Center) { Text("Gładzik\ndotknięcie = klik, dwa palce = przewijanie", color = Color.Gray, textAlign = TextAlign.Center, fontSize = 13.sp) }
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), Arrangement.spacedBy(6.dp)) {
            Key({ command("click", "button" to "right"); refreshPreview() }, "Prawy klik")
            listOf("Enter" to "enter", "⌫" to "backspace", "Esc" to "escape", "Tab" to "tab", "↑" to "up", "↓" to "down", "←" to "left", "→" to "right", "Adres" to "address_bar", "Wstecz" to "back", "Nowa karta" to "new_tab").forEach { (label, key) ->
                Key({ command("key", "key" to key); refreshPreview() }, label)
            }
            Key({ command("preview") }, "Odśwież")
        }
    }

    /** Karty rozmów: najpierw agent tego programu, potem inne terminale, na końcu asystent. */
    @Composable private fun Tabs() {
        Row(Modifier.fillMaxWidth().padding(bottom = 8.dp).horizontalScroll(rememberScrollState()), Arrangement.spacedBy(8.dp)) {
            (agents + Agent("", "makra i sterowanie", "Asystent", "")).forEach { a ->
                val on = a.id == tab
                val works = a.status == "busy" || a.id in busy
                Row(Modifier.height(56.dp).widthIn(min = 116.dp, max = 190.dp).clip(RoundedCornerShape(14.dp)).background(if (on) green else Card)
                    .then(if (a.id in unread) Modifier.border(2.dp, Good, RoundedCornerShape(14.dp)) else Modifier)
                    .clickable(!on) { voice.hush(); if (listening) { voice.cancel(); listening = false; heard = "" }; command("mode", "id" to a.id, "quiet" to true) }.padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(9.dp).clip(CircleShape).background(when { works -> Warn; a.status == "closed" -> Color.DarkGray; else -> Good }))
                    Spacer(Modifier.width(9.dp))
                    Column {
                        Text(a.folder.ifEmpty { "Zamknięta" }, color = Color.White, fontSize = 15.sp, lineHeight = 18.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(if (works) "pracuje…" else if (a.id in unread) "skończył, zobacz" else a.name, color = if (on) Color.White else if (works) Warn else if (a.id in unread) Good else Color.Gray, fontSize = 11.sp, lineHeight = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
    }
    @Composable private fun Switches() {
        // Podczas mówienia ekran nie gaśnie nigdy, a z włączonym przyciskiem przez cały czas
        val awake = keepOn || listening || watching != null
        LaunchedEffect(awake) { if (awake) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
        val item: @Composable RowScope.(String, String, Color, Boolean, () -> Unit) -> Unit = { label, state, color, enabled, click ->
            Column(Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).background(Card).clickable(enabled) { click() }.padding(vertical = 8.dp, horizontal = 4.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(label, color = Color.White, fontSize = 12.sp, maxLines = 1)
                Text(state, color = color, fontSize = 15.sp)
            }
        }
        val limit: @Composable RowScope.(String, String, Boolean?) -> Unit = { label, name, on ->
            item(label, when (on) { null -> "–"; true -> "WŁĄCZONE"; false -> "WYŁĄCZONE" }, when (on) { null -> Color.Gray; true -> Good; false -> Color(0xFFFF7A70) }, on != null) {
                if (!command("limit", "name" to name, "on" to (on != true))) add(Entry(false, "Brak połączenia z PC. Nic nie zmieniono."))
            }
        }
        Row(Modifier.fillMaxWidth().padding(bottom = 8.dp), Arrangement.spacedBy(8.dp)) {
            limit("Sterowanie PC", "control", allowControl)
            limit("Pliki i wysyłanie", "write", allowWrite)
            item("Ekran telefonu", if (keepOn) "NIE GAŚNIE" else "GAŚNIE", if (keepOn) Good else Color.Gray, true) { keepOn = !keepOn; prefs.edit().putBoolean("keepOn", keepOn).apply() }
        }
    }

    private class Tile(val icon: String, val name: String, val color: Color = Card, val enabled: Boolean = true, val note: String = "", val keepOpen: Boolean = false, val dot: Color? = null, val tap: () -> Unit)

    /** Polecenie z kafelka. W Pilocie tekst wpisałby się na komputerze, więc najpierw z niego wychodzimy. */
    private fun order(text: String) { pilot = false; say(text, "macro") } // "macro": wykonuje komputer, także na karcie innego agenta
    private fun iconFor(text: String) = when {
        text.contains("angielski") -> "🌍"; text.contains("głos na tekst") -> "🎤"; text.contains("discord", true) -> "💬"; text.contains("lustro", true) -> "📱"
        text.contains("repo", true) || text.contains("folder", true) -> "📁"; text.contains("bug", true) -> "🐞"; text.contains("nexus", true) -> "🌐"; text.contains("steam", true) || text.contains("gr", true) -> "🎮"; else -> "⚡"
    }

    private val green get() = Deep // kafelki włączone i makra
    private val ready get() = online && dictating.isEmpty() // przy dyktowaniu polecenie wpisałoby się na czat

    /** Panel ze stronami. Na pierwszej stronie mogą być stałe kafelki, a pod nimi i na dalszych stronach makra. */
    @Composable private fun Panel(state: DrawerState, list: SnapshotStateList<Macro>, fixed: (@Composable () -> Unit)? = null) = ModalDrawerSheet(Modifier.fillMaxWidth(), drawerShape = RectangleShape, drawerContainerColor = Bg) {
        val scope = rememberCoroutineScope()
        BackHandler(state.isOpen) { scope.launch { state.close() } }
        val pages = minOf((list.maxOfOrNull { it.page } ?: 0) + 2, MAX_PAGES) // zawsze jedna pusta na zapas
        val pager = rememberPagerState { pages }
        var dragged by remember { mutableStateOf<Macro?>(null) }
        var finger by remember { mutableStateOf(Offset.Zero) }
        var origin by remember { mutableStateOf(Offset.Zero) }
        var moved by remember { mutableStateOf(false) }
        // Położenie liczone w chwili użycia, bo zapamiętane psuje się po przesunięciu panelu lub strony
        val tileAt = remember { mutableStateMapOf<String, LayoutCoordinates>() }
        val pageAt = remember { mutableStateMapOf<Int, LayoutCoordinates>() }
        fun LayoutCoordinates?.under() = this != null && isAttached && boundsInRoot().contains(finger)
        val overPage = if (dragged != null && moved) pageAt.entries.firstOrNull { it.key < pages && it.value.under() }?.key else null
        // Krawędź ekranu prowadzi do drugiego panelu: z lewego prawa, z prawego lewa
        val left = list === shortcuts
        var width by remember { mutableStateOf(0f) }
        val edge = with(LocalDensity.current) { 40.dp.toPx() }
        fun atEdge() = moved && width > 0 && pageAt.none { it.key < pages && it.value.under() } && (if (left) finger.x > width - edge else finger.x < edge)
        val crossing = dragged != null && atEdge()
        // Trzymanie w miejscu otwiera edycję, a przytrzymanie nad numerem przełącza stronę
        LaunchedEffect(dragged, moved) { val m = dragged; if (m != null && !moved) { delay(EDIT_HOLD_MS - 500); dragged = null; editing = Edit(list, m, m.page) } }
        LaunchedEffect(overPage) { overPage?.let { delay(300); pager.animateScrollToPage(it) } }
        fun drop() {
            val m = dragged ?: return
            dragged = null
            if (!moved) return
            if (atEdge()) {
                list.removeAll { it.id == m.id }
                (if (left) rightShortcuts else shortcuts).add(m.copy(page = 0)); saveShortcuts()
                Toast.makeText(this@MainActivity, "${m.name}: przeniesione na ${if (left) "prawy" else "lewy"} panel", Toast.LENGTH_SHORT).show()
                return
            }
            val page = pageAt.entries.firstOrNull { it.key < pages && it.value.under() }?.key ?: pager.currentPage
            val before = list.firstOrNull { it.page == page && it.id != m.id && tileAt[it.id].under() }
            // Przy przesuwaniu do przodu makro staje za wskazanym kafelkiem, czyli dokładnie na jego miejscu
            val forward = before != null && m.page == page && list.indexOfFirst { it.id == m.id } < list.indexOf(before)
            list.removeAll { it.id == m.id }
            val index = before?.let { b -> list.indexOfFirst { it.id == b.id } + if (forward) 1 else 0 } ?: list.size
            list.add(index, m.copy(page = page)); saveShortcuts()
        }
        Box(Modifier.fillMaxSize().onGloballyPositioned { origin = it.positionInRoot(); width = it.size.width.toFloat() }) {
            Column(Modifier.fillMaxSize().padding(10.dp)) {
                HorizontalPager(pager, Modifier.weight(1f).fillMaxWidth(), beyondViewportPageCount = MAX_PAGES, userScrollEnabled = false, pageSpacing = 10.dp, verticalAlignment = Alignment.Top) { page ->
                    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState(), enabled = dragged == null), Arrangement.spacedBy(8.dp)) {
                        if (page == 0) fixed?.invoke()
                        val mine = list.filter { it.page == page }
                        Grid(mine.size + 1) { i ->
                            val m = mine.getOrNull(i)
                            if (m == null) TileBox(Tile("➕", "Dodaj") {}, Modifier.clickable { editing = Edit(list, null, page) })
                            else {
                                var place by remember { mutableStateOf<LayoutCoordinates?>(null) }
                                val tap by rememberUpdatedState { if (ready) { pilot = false; say(m.say, "macro"); scope.launch { closePanels() } } }
                                val current by rememberUpdatedState(m)
                                TileBox(Tile(iconFor(m.say), m.name, if (dragged?.id == m.id) Held else green, ready, dot = dotOf(m)) {}, Modifier
                                    .onGloballyPositioned { place = it; tileAt[m.id] = it }
                                    .pointerInput(m.id) {
                                        awaitEachGesture {
                                            val down = awaitFirstDown()
                                            val held = awaitLongPressOrCancellation(down.id)
                                            if (held == null) { // puszczone od razu = dotknięcie; przejęte przez przewijanie = nic
                                                if (currentEvent.changes.any { it.id == down.id && it.changedToUp() }) tap()
                                                return@awaitEachGesture
                                            }
                                            place?.let { finger = it.localToRoot(held.position) }
                                            val start = finger
                                            moved = false; dragged = current
                                            val finished = drag(held.id) { change ->
                                                place?.takeIf { it.isAttached }?.let { finger = it.localToRoot(change.position) }
                                                if ((finger - start).getDistance() > 16.dp.toPx()) moved = true
                                                change.consume()
                                            }
                                            if (finished) drop() else dragged = null
                                        }
                                    })
                            }
                        }
                    }
                }
                Text(if (dragged == null) "Przytrzymaj i przeciągnij. 5 sekund = edycja.\nKropka: zielona = za darmo, pomarańczowa = zużywa limit." else if (crossing) "Puść, a makro przejdzie na ${if (left) "prawy" else "lewy"} panel" else if (moved) "Upuść na kafelku, numerze strony albo przy ${if (left) "prawej" else "lewej"} krawędzi" else "Trzymaj dalej, aby edytować, albo przeciągnij", Modifier.padding(vertical = 6.dp), if (dragged == null) Color.Gray else Warn, fontSize = 12.sp)
                // Strony zmienia tylko ten pasek: dotknięcie numeru albo przesuwanie. Przesunięcie po kafelkach zamyka panel.
                val strip = rememberScrollState()
                val count by rememberUpdatedState(pages)
                val cell = with(LocalDensity.current) { 60.dp.toPx() }
                LaunchedEffect(pager.currentPage, strip.maxValue) { strip.animateScrollTo(((pager.currentPage - 2) * cell).toInt().coerceIn(0, strip.maxValue)) }
                Row(Modifier.fillMaxWidth().height(60.dp).pointerInput(Unit) {
                    var from = 0; var sum = 0f; var goal = 0
                    detectHorizontalDragGestures({ from = pager.currentPage; goal = from; sum = 0f }) { change, by ->
                        change.consume(); sum += by
                        val page = (from - (sum / cell).toInt()).coerceIn(0, count - 1)
                        if (page != goal) { goal = page; scope.launch { pager.animateScrollToPage(page) } }
                    }
                }.horizontalScroll(strip, enabled = false), Arrangement.spacedBy(8.dp)) {
                    repeat(pages) { p ->
                        Box(Modifier.size(52.dp).clip(RoundedCornerShape(14.dp)).background(when (p) { overPage -> Warn; pager.currentPage -> green; else -> Card })
                            .onGloballyPositioned { pageAt[p] = it }.clickable { scope.launch { pager.animateScrollToPage(p) } }, Alignment.Center) { Text("${p + 1}", color = if (p == overPage) Bg else Color.White, fontSize = 18.sp) }
                    }
                }
            }
            if (dragged != null && moved) Box(Modifier.align(if (left) Alignment.CenterEnd else Alignment.CenterStart).fillMaxHeight().width(if (crossing) 40.dp else 8.dp).background(if (crossing) Warn.copy(alpha = 0.75f) else Accent.copy(alpha = 0.55f)), Alignment.Center) {
                if (crossing) Text(if (left) "▶" else "◀", color = Bg, fontSize = 24.sp)
            }
            dragged?.takeIf { moved }?.let { m ->
                val wide = tileAt[m.id]?.size?.width?.toFloat() ?: 300f
                Box(Modifier.offset { IntOffset((finger.x - origin.x - wide / 2).toInt(), (finger.y - origin.y - 136.dp.toPx()).toInt()) }.width(with(LocalDensity.current) { wide.toDp() })) { TileBox(Tile(iconFor(m.say), m.name, Held, dot = dotOf(m)) {}, Modifier) }
            }
        }
    }
    @Composable private fun Title(text: String) = Text(text, color = Color.Gray, fontSize = 13.sp)
    @Composable private fun LeftPanel() = Panel(drawer, shortcuts)
    @Composable private fun RightPanel() = Panel(rightDrawer, rightShortcuts) {
        Tiles(listOf(
            Tile("🖱️", if (pilot) "Zamknij Pilota" else "Pilot", green, enabled = online) { pilot = !pilot; typed = ""; if (pilot) command("preview") },
            Tile(if (readAloud) "🔊" else "🔇", if (readAloud) "Czytanie wł." else "Czytanie wył.", if (readAloud) green else Card, keepOpen = true) { setAloud(!readAloud) },
            Tile("📡", if (live) "Na żywo wł." else "Na żywo wył.", if (live) green else Card, keepOpen = true) { switchLive(!live) },
            Tile("⏰", if (wake) "Wakeup wł." else "Wakeup wył.", if (wake) green else Card, note = if (wake && tab.isEmpty()) "wybierz kartę agenta" else "", keepOpen = true) { switchWake(!wake) },
            Tile("🪟", "Aktywne okno", enabled = online) { pilot = false; command("shot", "target" to "active") }) +
            (1..3).map { n -> Tile("🖥️", "Ekran $n na żywo", enabled = online) { pilot = false; watch(n) } } +
            listOf(Triple("🤖", "Agenci", "jacy agenci"), Triple("📦", "Commity", "nowe commity"), Triple("📊", "Limity", "usage")).map { (icon, label, text) -> Tile(icon, label, enabled = ready) { order(text) } } +
            Tile("📱", if (mirror) "Zamknij lustro" else "Lustro telefonu", if (mirror) green else Card, enabled = ready) { order("lustro telefonu") } +
            Tile("🎧", if (mirrorSound) "Dźwięk lustra: komputer" else "Dźwięk lustra: telefon", if (mirrorSound) green else Card, enabled = online, keepOpen = true) { command("mirror_sound", "on" to !mirrorSound) })
        Title("Moje makra")
    }
    /** Trzy kolumny. */
    @Composable private fun Grid(count: Int, cell: @Composable (Int) -> Unit) {
        (0 until count).chunked(3).forEach { row ->
            Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp)) {
                row.forEach { i -> Box(Modifier.weight(1f)) { key(i) { cell(i) } } }
                repeat(3 - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
    @Composable private fun TileBox(t: Tile, modifier: Modifier) = Box(Modifier.fillMaxWidth().then(modifier).height(106.dp).clip(RoundedCornerShape(16.dp)).background(t.color)) {
        Column(Modifier.fillMaxSize().padding(5.dp), Arrangement.Center, Alignment.CenterHorizontally) {
        Text(t.icon, fontSize = 36.sp, lineHeight = 42.sp)
        Text(t.name, color = if (t.enabled) Color.White else Color.Gray, fontSize = 13.sp, lineHeight = 15.sp, maxLines = 2, textAlign = TextAlign.Center, overflow = TextOverflow.Ellipsis)
        if (t.note.isNotEmpty()) Text(t.note, color = Warn, fontSize = 10.sp, lineHeight = 11.sp)
        }
        t.dot?.let { Box(Modifier.align(Alignment.TopEnd).padding(9.dp).size(11.dp).clip(CircleShape).background(it)) }
    }
    @Composable private fun Tiles(tiles: List<Tile>) {
        val scope = rememberCoroutineScope()
        Grid(tiles.size) { i -> val t = tiles[i]; TileBox(t, Modifier.clickable(t.enabled) { t.tap(); if (!t.keepOpen) scope.launch { closePanels() } }) }
    }
    private fun loadShortcuts(key: String, into: SnapshotStateList<Macro>): Boolean {
        val saved = prefs.getString(key, null)?.let { runCatching { JSONArray(it) }.getOrNull() } ?: return false
        for (i in 0 until saved.length()) saved.getJSONObject(i).let { into.add(Macro(it.getString("name"), it.getString("say"), it.optInt("page").coerceIn(0, MAX_PAGES - 1))) }
        return true
    }
    private fun saveShortcuts() {
        val json = { list: List<Macro> -> JSONArray().also { l -> list.forEach { l.put(JSONObject().put("name", it.name).put("say", it.say).put("page", it.page)) } }.toString() }
        prefs.edit().putString("shortcuts", json(shortcuts)).putString("shortcutsRight", json(rightShortcuts)).apply()
    }
    @Composable private fun ShortcutDialog(edit: Edit) {
        val old = edit.old
        var name by remember(edit) { mutableStateOf(old?.name ?: "") }
        var text by remember(edit) { mutableStateOf(old?.say ?: log.lastOrNull { it.mine }?.text ?: "") }
        AlertDialog({ editing = null }, title = { Text(if (old == null) "Nowe makro" else "Zmień makro") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(name, { name = it.take(20) }, label = { Text("Nazwa") }, singleLine = true)
                    OutlinedTextField(text, { text = it.take(500) }, label = { Text("Polecenie, jak głosem") }, maxLines = 3)
                    LaunchedEffect(text) { delay(400); if (text.isNotBlank()) command("macro_check", "text" to text.trim()) }
                    when (free[text.trim()]) {
                        true -> Text("✓ Bez AI. Program " + (does[text.trim()].orEmpty().ifEmpty { "to wykona" }), color = Good, fontSize = 13.sp)
                        false -> Text("Program tego nie zna, więc za każdym razem użyje AI.", color = Warn, fontSize = 13.sp)
                        null -> {}
                    }
                    if (free[text.trim()] != null && ready) OutlinedButton({ editing = null; pageForAi = edit.page; pilot = false; say("Zrób makro" + (if (name.isBlank()) "" else " o nazwie " + name.trim()) + ": " + text.trim()) }) { Text("Niech AI ułoży makro (raz)") }
                    if (old != null) TextButton({ edit.list.removeAll { it.id == old.id }; saveShortcuts(); editing = null }) { Text("Usuń makro", color = Color(0xFFFF7A70)) }
                }
            },
            confirmButton = { Button({
                val index = edit.list.indexOfFirst { it.id == old?.id }
                if (index < 0) edit.list.add(Macro(name.trim(), text.trim(), edit.page)) else edit.list[index] = edit.list[index].copy(name = name.trim(), say = text.trim())
                command("macro_check", "text" to text.trim())
                saveShortcuts(); editing = null
            }, enabled = name.isNotBlank() && text.isNotBlank()) { Text("Zapisz") } },
            dismissButton = { TextButton({ editing = null }) { Text("Wróć") } })
    }

    @Composable private fun Header() = Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(10.dp).clip(CircleShape).background(if (online) Good else Color.Red))
        Spacer(Modifier.width(8.dp))
        val s = stats; val u = usage
        val percent = { key: String -> u?.optJSONObject(key)?.let { if (it.optLong("resetsAt") * 1000 < System.currentTimeMillis()) "0%" else "${it.optInt("percent")}%" } ?: "–" }
        Text(if (!online) "Szukam komputera…" else "RAM ${s?.optDouble("ramUsed") ?: "–"}/${s?.optDouble("ramTotal") ?: "–"} GB · CPU ${s?.optInt("cpu") ?: "–"}%\nLimit 5h: ${percent("fiveHour")} · tydzień: ${percent("week")}",
            Modifier.weight(1f), Color.White, fontSize = 13.sp, lineHeight = 18.sp)
        var menu by remember { mutableStateOf(false) }
        Box {
            TextButton({ menu = true }) { Text(model.replaceFirstChar { it.uppercase() } + " ▾") }
            DropdownMenu(menu, { menu = false }) {
                Text("Model asystenta (nie zmienia agentów w terminalach)", Modifier.padding(horizontal = 12.dp, vertical = 6.dp).widthIn(max = 230.dp), Color.Gray, fontSize = 12.sp, lineHeight = 15.sp)
                listOf("haiku" to "Haiku: szybki, mało limitu", "sonnet" to "Sonnet: mądrzejszy", "opus" to "Opus: najmocniejszy").forEach { (id, label) ->
                    DropdownMenuItem({ Text((if (id == model) "✓ " else "") + label) }, { model = id; prefs.edit().putString("model", id).apply(); menu = false })
                }
                HorizontalDivider()
                DropdownMenuItem({ Text(if (readAloud) "Wyłącz czytanie na głos" else "Włącz czytanie na głos") }, { setAloud(!readAloud); menu = false })
                DropdownMenuItem({ Text(if (themeBlue) "🎨 Zielony motyw" else "🎨 Niebieski motyw") }, { themeBlue = !themeBlue; prefs.edit().putBoolean("themeBlue", themeBlue).apply(); menu = false })
                DropdownMenuItem({ Text("🧹 Wyczyść pamięć asystenta" + (memory?.let { " ($it%)" } ?: "")) }, { command("new"); logOf("").clear(); menu = false })
                DropdownMenuItem({ Text("Rozłącz z komputerem") }, { link.forget(); paired = false; pairInfo = null; logs.clear(); agents.clear(); tab = ""; menu = false })
            }
        }
    }

    @Composable private fun Bubble(e: Entry) = Row(Modifier.fillMaxWidth(), if (e.mine) Arrangement.End else Arrangement.Start) {
        if (e.image != null) Image(e.image.asImageBitmap(), "Zrzut ekranu", Modifier.fillMaxWidth().heightIn(max = 320.dp).clip(RoundedCornerShape(12.dp)).clickable { zoomed = e.image }, contentScale = ContentScale.Fit)
        else Column(horizontalAlignment = if (e.mine) Alignment.End else Alignment.Start) {
            SelectionContainer(Modifier.widthIn(max = 320.dp).clip(RoundedCornerShape(16.dp)).background((if (e.mine) Deep else Card).copy(alpha = 0.72f)).padding(12.dp)) { Text(e.text, color = Color.White) }
            when (e.state) {
                "sending" -> "Wysyłam…" to Color.Gray
                "received" -> "✓ Jest na komputerze" to Color.Gray
                "delivered" -> "✓✓ Doszło do Claude" to Accent
                "failed" -> "✗ Nie doszło. Dotknij, aby wysłać ponownie" to Color(0xFFFF7A70)
                "unknown" -> "? Brak potwierdzenia. Dotknij, aby wysłać ponownie" to Warn
                else -> null
            }?.let { (label, color) ->
                val retry = e.state == "failed" || e.state == "unknown"
                Text(label, Modifier.clickable(retry) { log.remove(e); say(e.text) }.padding(horizontal = 6.dp, vertical = if (retry) 10.dp else 2.dp), color, fontSize = 13.sp)
            }
        }
    }

    /** Na lewo od mikrofonu: AUTO wysyła po ciszy, RĘCZNY dopiero po drugim dotknięciu mikrofonu. */
    @Composable private fun MicMode() = Column(Modifier.height(52.dp).clip(RoundedCornerShape(12.dp)).background(if (manualMic) Deep else Card)
        .clickable(!listening) { manualMic = !manualMic; prefs.edit().putBoolean("manualMic", manualMic).apply() }.padding(horizontal = 8.dp), Arrangement.Center, Alignment.CenterHorizontally) {
        Text("Mikrofon", color = Color.Gray, fontSize = 10.sp, lineHeight = 13.sp)
        Text(if (manualMic) "RĘCZNY" else "AUTO", color = if (manualMic) Color.White else Accent, fontSize = 12.sp, lineHeight = 15.sp)
    }

    /** Podpis i wersje na prawo od mikrofonu. */
    @Composable private fun Signature() = Column(horizontalAlignment = Alignment.End) {
        val blue = Color(0xFF62C8F5).copy(alpha = 0.8f)
        Text("apka $appVersion\nserwer ${serverVersion.ifEmpty { "–" }}", color = Color.Gray, fontSize = 11.sp, lineHeight = 14.sp, textAlign = TextAlign.End)
        Spacer(Modifier.height(4.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(painterResource(R.drawable.ic_bolt), null, Modifier.size(14.dp), blue)
            Spacer(Modifier.width(3.dp))
            Text("by iBlaster", color = blue, fontSize = 13.sp, maxLines = 1)
        }
    }

    /** Na co dzień tylko mikrofon. Pole tekstowe pokazuje się po dotknięciu ikony klawiatury i chowa po wysłaniu. */
    @Composable private fun Input() {
        var text by remember { mutableStateOf("") }
        var writing by remember { mutableStateOf(false) }
        val submit = { if (text.isNotBlank()) { say(text.trim()); text = ""; writing = false } }
        val busy = working != null && !listening && agent.isEmpty()
        val mic = @Composable { size: Int ->
            FilledIconButton(::micTapped, Modifier.size(size.dp), colors = IconButtonDefaults.filledIconButtonColors(if (listening) Color.Red else Accent, if (listening) Color.White else Bg)) {
                Icon(painterResource(R.drawable.ic_mic), if (listening) "Zakończ mówienie" else "Mów", Modifier.size((size / 2).dp))
            }
        }
        val keys = @Composable { IconButton({ writing = !writing }, Modifier.size(52.dp)) { Icon(painterResource(R.drawable.ic_keyboard), if (writing) "Schowaj pisanie" else "Pisz", Modifier.size(28.dp), if (writing) Accent else Color.Gray) } }
        if (!writing) Box(Modifier.fillMaxWidth().padding(vertical = 8.dp), Alignment.Center) {
            if (busy) Button({ command("stop") }, Modifier.height(80.dp).width(160.dp), colors = ButtonDefaults.buttonColors(Warn, Bg)) { Text("Stop", fontSize = 22.sp) } else mic(80)
            Row(Modifier.align(Alignment.CenterStart), verticalAlignment = Alignment.CenterVertically) { keys(); MicMode() }
            Box(Modifier.align(Alignment.BottomEnd)) { Signature() }
        } else {
            val focus = remember { FocusRequester() }
            LaunchedEffect(Unit) { focus.requestFocus() }
            BackHandler { writing = false }
            Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                keys()
                OutlinedTextField(text, { text = it }, Modifier.weight(1f).focusRequester(focus), placeholder = { Text(if (pilot) "Pisz na komputerze…" else "Napisz…", maxLines = 1, overflow = TextOverflow.Ellipsis) }, maxLines = 4,
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send), keyboardActions = KeyboardActions(onSend = { submit() }), shape = RoundedCornerShape(24.dp))
                Spacer(Modifier.width(8.dp))
                when {
                    text.isNotBlank() -> Button(submit) { Text("Wyślij") }
                    busy -> Button({ command("stop") }, colors = ButtonDefaults.buttonColors(Warn)) { Text("Stop") }
                    else -> mic(64)
                }
            }
        }
    }

    @Composable private fun ApprovalDialog(a: Approval) {
        val answer = { allow: Boolean -> command("approve", "id" to a.id, "allow" to allow); approvals.remove(a); Unit }
        AlertDialog({ }, title = { Text(a.title) }, // dotknięcie obok niczego nie zatwierdza
            text = {
                Column(Modifier.heightIn(max = 360.dp).verticalScroll(rememberScrollState())) {
                    if (a.note.isNotEmpty()) { Text(a.note); Spacer(Modifier.height(8.dp)) }
                    Text(a.detail, fontFamily = FontFamily.Monospace, fontSize = 13.sp, color = Warn)
                }
            },
            confirmButton = { Button({ answer(true) }) { Text("Pozwól") } }, dismissButton = { TextButton({ answer(false) }) { Text("Odmów") } })
    }

    /** Obraz do przybliżania dwoma palcami i przesuwania. image czytamy dopiero przy rysowaniu, więc nowa klatka nie przebudowuje ekranu. */
    @Composable private fun Viewer(id: Any, turns: Int, modifier: Modifier, image: () -> Bitmap?) {
        var scale by remember(id, turns) { mutableFloatStateOf(1f) }
        var offset by remember(id, turns) { mutableStateOf(Offset.Zero) }
        val side = turns % 2 == 1
        val paint = remember { android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG) }
        fun fit(b: Bitmap, w: Float, h: Float) = minOf(w / (if (side) b.height else b.width), h / (if (side) b.width else b.height))
        // Obraz nie może uciec poza ekran
        fun inside(b: Bitmap, w: Float, h: Float, o: Offset, zoom: Float): Offset {
            val k = fit(b, w, h) * zoom
            val x = maxOf(0f, ((if (side) b.height else b.width) * k - w) / 2); val y = maxOf(0f, ((if (side) b.width else b.height) * k - h) / 2)
            return Offset(o.x.coerceIn(-x, x), o.y.coerceIn(-y, y))
        }
        Box(modifier.clipToBounds().pointerInput(id, turns) {
            detectTransformGestures { centroid, pan, zoom, _ ->
                val b = image() ?: return@detectTransformGestures
                val w = size.width.toFloat(); val h = size.height.toFloat()
                val next = (scale * zoom).coerceIn(1f, 12f)
                val finger = centroid - Offset(w / 2, h / 2) // przybliżamy to, co jest między palcami
                offset = inside(b, w, h, finger + pan - (finger - offset) * (next / scale), next)
                scale = next
            }
        }.drawBehind {
            val b = image() ?: return@drawBehind
            val at = inside(b, size.width, size.height, offset, scale)
            val k = fit(b, size.width, size.height) * scale
            drawIntoCanvas {
                val c = it.nativeCanvas
                c.save()
                c.translate(size.width / 2 + at.x, size.height / 2 + at.y); c.rotate(90f * turns); c.scale(k, k)
                c.drawBitmap(b, -b.width / 2f, -b.height / 2f, paint)
                c.restore()
            }
        })
    }
    @Composable private fun RowScope.BarButton(label: String, color: Color = Card, weight: Float = 1f, click: () -> Unit) =
        Box(Modifier.weight(weight).height(52.dp).clip(RoundedCornerShape(14.dp)).background(color).clickable { click() }, Alignment.Center) { Text(label, color = Color.White, fontSize = 16.sp, maxLines = 1) }

    /** Monitor komputera na żywo, na cały ekran. */
    @Composable private fun LiveScreen(screen: Int) {
        BackHandler { watch(null) }
        var late by remember { mutableStateOf(false) }
        val empty = frame == null
        LaunchedEffect(screen, online, empty) { late = false; if (online && empty) { delay(8000); late = true } }
        Column(Modifier.fillMaxSize().background(Color.Black).clickable(remember { MutableInteractionSource() }, null) {}.safeDrawingPadding().padding(horizontal = 8.dp, vertical = 6.dp), Arrangement.spacedBy(6.dp)) {
            if (controlled) Button({ command("stop") }, Modifier.fillMaxWidth().height(64.dp), shape = RoundedCornerShape(14.dp), colors = ButtonDefaults.buttonColors(Color(0xFFC62828), Color.White)) { Text("STOP: AI steruje komputerem", fontSize = 18.sp) }
            Box(Modifier.weight(1f).fillMaxWidth(), Alignment.Center) {
                Viewer(screen, turns, Modifier.fillMaxSize()) { frame }
                val note = when {
                    !online -> "Szukam komputera…"
                    watchError.isNotEmpty() -> watchError
                    late -> "Komputer nie wysyła obrazu. Uruchom na nim ponownie serwer Pocket Rig."
                    empty -> "Łączę z ekranem $screen…"
                    else -> ""
                }
                if (note.isNotEmpty()) Text(note, Modifier.clip(RoundedCornerShape(12.dp)).background(Card).padding(14.dp), Color.White, textAlign = TextAlign.Center)
            }
            Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp)) {
                if (screens > 1) for (n in 1..screens) BarButton("$n", if (n == screen) green else Card, 0.6f) { if (n != screen) watch(n) }
                BarButton("⟳ Obróć", weight = 1.5f) { turns = (turns + 1) % 4; prefs.edit().putInt("turns", turns).apply() }
                BarButton("Zamknij", Color(0xFF5C3A1F), 1.4f) { watch(null) }
            }
        }
    }
    @Composable private fun Zoom(b: Bitmap) {
        var turned by remember(b) { mutableIntStateOf(0) }
        BackHandler { zoomed = null }
        Column(Modifier.fillMaxSize().background(Color.Black).clickable(remember { MutableInteractionSource() }, null) {}.safeDrawingPadding().padding(horizontal = 8.dp, vertical = 6.dp), Arrangement.spacedBy(6.dp)) {
            Viewer(b, turned, Modifier.weight(1f).fillMaxWidth()) { b }
            Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp)) {
                BarButton("⟳ Obróć") { turned = (turned + 1) % 4 }
                BarButton("Zamknij", Color(0xFF5C3A1F)) { zoomed = null }
            }
        }
    }
}
