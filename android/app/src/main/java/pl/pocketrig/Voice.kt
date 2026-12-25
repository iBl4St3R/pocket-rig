package pl.pocketrig

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale

/** Polskie rozpoznawanie mowy i lektor wbudowane w Androida. */
class Voice(private val context: Context, private val onPartial: (String) -> Unit, private val onEnd: (text: String?, error: String?) -> Unit) {
    private var recognizer: SpeechRecognizer? = null
    private var ttsReady = false
    private val tts: TextToSpeech = TextToSpeech(context) { status -> if (status == TextToSpeech.SUCCESS) setPolish() }

    private val main = Handler(Looper.getMainLooper())
    private var utterance = 0
    private val queued = mutableSetOf<String>() // czytane i czekające wypowiedzi

    private fun setPolish() {
        ttsReady = tts.setLanguage(Locale("pl", "PL")) >= TextToSpeech.LANG_AVAILABLE
        tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String) {}
            override fun onDone(id: String) = ended(id)
            @Deprecated("Deprecated in Java") override fun onError(id: String) = ended(id)
            private fun ended(id: String) { main.post { queued.remove(id); if (id == utterance.toString()) quiet() } }
        })
    }
    private fun quiet() { utterance++; queued.clear() }

    fun speak(text: String) {
        if (!ttsReady) return
        // Lektor nie powinien czytać znaczników ani całych adresów
        val clean = text.replace(Regex("https?://\\S+"), "link").replace(Regex("[*_`#]"), "")
        tts.speak(clean.take(TextToSpeech.getMaxSpeechInputLength() - 1), TextToSpeech.QUEUE_FLUSH, null, (++utterance).toString())
        queued.clear(); queued.add(utterance.toString())
    }
    /** Relacja na żywo: dokłada na koniec kolejki. Gdy lektor nie nadąża, pomija opisy czynności, ale nie zdania agenta. */
    fun speakLive(text: String, english: Boolean, step: Boolean) {
        if (!ttsReady || step && queued.size >= 3) return
        val clean = text.replace(Regex("https?://\\S+"), "link").replace(Regex("[*_`#]"), "")
        val foreign = english && tts.setLanguage(Locale.US) >= TextToSpeech.LANG_AVAILABLE
        val id = (++utterance).toString()
        queued.add(id)
        tts.speak(clean.take(TextToSpeech.getMaxSpeechInputLength() - 1), TextToSpeech.QUEUE_ADD, null, id)
        if (english) tts.setLanguage(Locale("pl", "PL"))
        if (english && !foreign) android.util.Log.w("PocketRig", "Brak angielskiego lektora")
    }
    fun hush() { tts.stop(); quiet() }

    companion object {
        private const val PAUSE_MS = 2500L // rozpoznawanie oddaje słowa z opóźnieniem, w praktyce to około 2 sekund ciszy
        private const val START_MS = 6000L // tyle czekamy na pierwsze słowo
        private const val MANUAL_MS = 5 * 60_000L // tryb ręczny: tylko zabezpieczenie przed zapomnianym mikrofonem
        private val PASSING = setOf(SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT, SpeechRecognizer.ERROR_RECOGNIZER_BUSY, SpeechRecognizer.ERROR_CLIENT)
        private val WHOLE = Regex("^(wycisz( się)?|cicho|cisza|ucisz się|zamilcz|przestań( czytać)?|stop)[.!]?$", RegexOption.IGNORE_CASE)
        private val ANYWHERE = Regex("(wycisz|ucisz się|zamilcz|przestań czytać)", RegexOption.IGNORE_CASE)
        fun isQuiet(text: String, anywhere: Boolean = false) = if (anywhere) ANYWHERE.containsMatchIn(text) else WHOLE.matches(text.trim())
    }

    private fun request() = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "pl-PL")
        .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)

    // Android kończy słuchanie po krótkiej ciszy. Sklejamy więc kolejne fragmenty,
    // a całość wysyłamy dopiero po PAUSE_MS bez mowy albo po dotknięciu mikrofonu.
    private var session = 0
    private var finishing = false
    private var manual = false // cisza nie kończy, tylko finish()
    private val parts = mutableListOf<String>()
    private var lastHeard = 0L
    private val pauseOver: Runnable = object : Runnable {
        override fun run() {
            val left = lastHeard + (if (manual) MANUAL_MS else if (parts.isEmpty()) START_MS else PAUSE_MS) - SystemClock.uptimeMillis()
            if (finishing || left <= 0) deliver("Nic nie usłyszałem") else main.postDelayed(this, left)
        }
    }
    /** Czeka na dalszy ciąg, a po ciszy wysyła. */
    private fun waitOn() { main.removeCallbacks(pauseOver); main.postDelayed(pauseOver, 50); val id = session; main.postDelayed({ if (id == session && !finishing) segment() }, 120) }

    fun listen(manual: Boolean = false) {
        hush()
        this.manual = manual
        if (!SpeechRecognizer.isRecognitionAvailable(context)) return onEnd(null, "Telefon nie ma usługi rozpoznawania mowy. Zainstaluj aplikację Google.")
        parts.clear(); finishing = false; lastHeard = SystemClock.uptimeMillis()
        segment()
    }
    private fun deliver(error: String? = null) {
        stopListening()
        val text = parts.joinToString(" ").trim()
        parts.clear()
        if (text.isNotEmpty()) onEnd(text, null) else onEnd(null, error)
    }
    private fun stopListening() { session++; main.removeCallbacks(pauseOver); recognizer?.destroy(); recognizer = null }

    private fun segment() {
        val id = ++session
        recognizer?.destroy()
        recognizer = SpeechRecognizer.createSpeechRecognizer(context).apply {
            setRecognitionListener(object : RecognitionListener {
                private fun best(b: Bundle?) = b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                override fun onPartialResults(partial: Bundle?) {
                    if (id != session || best(partial).isBlank()) return
                    lastHeard = SystemClock.uptimeMillis()
                    main.removeCallbacks(pauseOver) // użytkownik mówi dalej
                    onPartial((parts + best(partial)).joinToString(" "))
                }
                override fun onResults(results: Bundle?) {
                    if (id != session) return
                    if (best(results).isNotBlank()) { parts.add(best(results)); lastHeard = SystemClock.uptimeMillis() }
                    if (finishing) return deliver("Nic nie usłyszałem")
                    onPartial(parts.joinToString(" "))
                    waitOn()
                }
                override fun onError(error: Int) {
                    if (id != session) return
                    // Chwilowe "nic nie słyszę" to jeszcze nie koniec: kończy dopiero cisza
                    if (!finishing && error in PASSING) return waitOn()
                    deliver(when (error) { // to, co już rozpoznano, i tak zostanie wysłane
                        SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "Nic nie usłyszałem"
                        SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "Rozpoznawanie mowy wymaga internetu albo pobranego języka polskiego"
                        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Brak zgody na mikrofon"
                        12, 13 -> "Pobierz język polski w ustawieniach rozpoznawania mowy"
                        else -> "Błąd rozpoznawania mowy ($error)"
                    })
                }
                override fun onReadyForSpeech(params: Bundle?) {}
                override fun onBeginningOfSpeech() { if (id == session) lastHeard = SystemClock.uptimeMillis() }
                override fun onRmsChanged(rmsdB: Float) {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {}
                override fun onEvent(eventType: Int, params: Bundle?) {}
            })
            startListening(request())
        }
    }
    /** Dotknięcie mikrofonu: wyślij to, co już powiedziano. */
    fun finish() {
        finishing = true
        recognizer?.stopListening()
        main.removeCallbacks(pauseOver)
        main.postDelayed(pauseOver, 1500) // gdyby rozpoznawanie nie oddało już wyniku
    }
    fun cancel() { stopListening(); parts.clear(); hush() }
    fun close() { recognizer?.destroy(); tts.shutdown() }
}
