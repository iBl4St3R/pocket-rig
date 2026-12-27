package pl.pocketrig

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import org.json.JSONObject
import java.io.IOException
import java.security.MessageDigest
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLContext
import javax.net.ssl.X509TrustManager

/** Szyfrowane połączenie z PC. Ufa wyłącznie certyfikatowi, którego odcisk był w kodzie QR. */
class Link(context: Context, private val onState: (Boolean) -> Unit, private val onMessage: (JSONObject) -> Unit, private val onFrame: (Int, Bitmap?) -> Unit, private val path: () -> String = { "/ws" }) {
    private val prefs = context.getSharedPreferences("rig", Context.MODE_PRIVATE)
    private val main = Handler(Looper.getMainLooper())
    private var client: OkHttpClient? = null
    private var socket: WebSocket? = null
    private var active = false
    private val retry = Runnable { open() }

    val paired get() = prefs.contains("token")

    private fun client(fingerprint: String): OkHttpClient {
        val trust = object : X509TrustManager {
            override fun checkClientTrusted(chain: Array<X509Certificate>, type: String) = throw CertificateException()
            override fun checkServerTrusted(chain: Array<X509Certificate>, type: String) {
                val hash = MessageDigest.getInstance("SHA-256").digest(chain[0].encoded).joinToString("") { "%02x".format(it) }
                if (hash != fingerprint) throw CertificateException("To nie jest sparowany komputer")
            }
            override fun getAcceptedIssuers() = emptyArray<X509Certificate>()
        }
        val ssl = SSLContext.getInstance("TLS").apply { init(null, arrayOf(trust), null) }
        return OkHttpClient.Builder()
            .sslSocketFactory(ssl.socketFactory, trust)
            .hostnameVerifier { _, _ -> true } // tożsamość potwierdza odcisk certyfikatu, nie nazwa
            .connectTimeout(5, TimeUnit.SECONDS)
            .pingInterval(15, TimeUnit.SECONDS)
            .build()
    }

    fun pair(link: String, result: (String?) -> Unit) {
        val uri = Uri.parse(link)
        val host = if (uri.scheme == "pocketrig") uri.getQueryParameter("h") else null
        val port = uri.takeIf { host != null }?.getQueryParameter("p")
        val code = uri.takeIf { host != null }?.getQueryParameter("c")
        val print = uri.takeIf { host != null }?.getQueryParameter("f")
        if (host == null || port == null || code == null || print == null) return result("To nie jest kod Pocket Rig")
        val request = try {
            Request.Builder().url("https://$host:$port/pair")
                .post(JSONObject().put("code", code).put("device", Build.MODEL).toString().toRequestBody("application/json".toMediaType())).build()
        } catch (e: IllegalArgumentException) { return result("Błędny adres w kodzie") }
        client(print).newCall(request).enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) { main.post { result("Brak połączenia z PC. Sprawdź WiFi i zaporę Windows.\n(${e.message})") } }
            override fun onResponse(call: Call, response: Response) {
                val token = response.use { r -> if (r.isSuccessful) runCatching { JSONObject(r.body!!.string()).getString("token") }.getOrNull() else null }
                main.post {
                    if (token == null) result("Kod wygasł. Wygeneruj nowy na PC.")
                    else {
                        prefs.edit().putString("host", host).putString("port", port).putString("print", print).putString("token", token).apply()
                        result(null)
                    }
                }
            }
        })
    }

    fun start() { if (paired && !active) { active = true; open() } }
    fun stop() { active = false; main.removeCallbacks(retry); socket?.close(1000, null); socket = null; client = null; onState(false) }
    fun forget() { stop(); prefs.edit().clear().apply() }
    fun send(message: JSONObject) = socket?.send(message.toString()) ?: false

    private fun open() {
        if (!active) return
        val c = client ?: client(prefs.getString("print", "")!!).also { client = it }
        val request = Request.Builder().url("wss://${prefs.getString("host", "")}:${prefs.getString("port", "")}${path()}")
            .header("Authorization", "Bearer ${prefs.getString("token", "")}").build()
        socket = c.newWebSocket(request, object : WebSocketListener() {
            private fun ifCurrent(ws: WebSocket, run: () -> Unit) { main.post { if (active && ws === socket) run() } }
            private fun lost(ws: WebSocket) = ifCurrent(ws) { onState(false); main.removeCallbacks(retry); main.postDelayed(retry, 2500) }
            override fun onOpen(webSocket: WebSocket, response: Response) = ifCurrent(webSocket) { onState(true) }
            override fun onMessage(webSocket: WebSocket, text: String) { val m = JSONObject(text); ifCurrent(webSocket) { onMessage(m) } }
            // Klatka podglądu: numer podglądu i JPEG. Dekodowanie tutaj, poza wątkiem ekranu.
            override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
                if (bytes.size < 2) return
                val image = bytes.toByteArray().let { BitmapFactory.decodeByteArray(it, 1, it.size - 1) }?.apply { setHasMipMap(true) } // ostrzejszy tekst po zmniejszeniu
                ifCurrent(webSocket) { onFrame(bytes[0].toInt() and 0xFF, image) }
            }
            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) { webSocket.close(1000, null); lost(webSocket) }
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = lost(webSocket)
        })
    }
}
