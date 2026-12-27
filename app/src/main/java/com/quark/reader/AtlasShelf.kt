package com.quark.reader

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.webkit.*
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File

/** Only packaged scene files and downsampled, known covers are reachable from JS. */
@SuppressLint("SetJavaScriptEnabled", "ViewConstructor")
internal class AtlasShelf(private val host: MainActivity) : WebView(host), ShelfNavigator {
    private val base = "https://appassets.androidplatform.net/"
    @Volatile private var covers = emptyMap<String, File>()
    private var ready = false
    private var pending: String? = null
    private var disposed = false

    init {
        setBackgroundColor(0xff100f14.toInt())
        settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            blockNetworkLoads = true
        }
        webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
                val path = request.url.toString().removePrefix(base)
                val missing = WebResourceResponse("text/plain", "UTF-8", 404, "Missing", emptyMap(), null)
                return try {
                    val cover = covers[path]
                    if (cover != null) {
                        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                        BitmapFactory.decodeFile(cover.path, opts)
                        while (maxOf(opts.outWidth, opts.outHeight) / opts.inSampleSize.coerceAtLeast(1) > 900)
                            opts.inSampleSize = opts.inSampleSize.coerceAtLeast(1) * 2
                        opts.inJustDecodeBounds = false
                        val bitmap = BitmapFactory.decodeFile(cover.path, opts) ?: return missing
                        val buffer = ByteArrayOutputStream()
                        bitmap.compress(Bitmap.CompressFormat.JPEG, 90, buffer)
                        bitmap.recycle()
                        WebResourceResponse("image/jpeg", null, ByteArrayInputStream(buffer.toByteArray()))
                    } else {
                        if (path in setOf("exhibit.jpg", "frieze.jpg", "spines.jpg", "arts.jpg")) {
                            return WebResourceResponse("image/jpeg", null, context.assets.open("atlas/$path"))
                        }
                        if (!path.matches(Regex("[a-zA-Z0-9_-]+\\.(html|css|js)"))) return missing
                        val type = when (path.substringAfterLast('.')) {
                            "js" -> "text/javascript"
                            "css" -> "text/css"
                            else -> "text/html"
                        }
                        WebResourceResponse(type, "UTF-8", context.assets.open("atlas/$path"))
                    }
                } catch (_: Exception) { missing }
            }
            override fun onPageFinished(view: WebView, url: String) {
                if (!disposed && url == base + "index.html") {
                    evaluateJavascript("!!window.atlas") { loaded ->
                        if (!disposed) {
                            if (loaded == "true") { ready = true; update() }
                            else host.useBasicShelf()
                        }
                    }
                }
            }
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                if (!disposed) host.useBasicShelf()
                return true
            }
        }
        addJavascriptInterface(object {
            @JavascriptInterface fun select(id: String, menu: Boolean) {
                post {
                    if (!disposed) host.books.firstOrNull { it.id == id }?.let {
                        if (menu) host.showActions(it) else host.openBook(it)
                    }
                }
            }
            @JavascriptInterface fun controls(hidden: Boolean) {
                post { if (!disposed) host.hideShelfControls(hidden) }
            }
            @JavascriptInterface fun fallback() { post { if (!disposed) host.useBasicShelf() } }
        }, "NativeShelf")
        loadUrl(base + "index.html")
    }

    fun update() {
        if (!ready || disposed) return
        val files = mutableMapOf<String, File>()
        val list = JSONArray()
        for (book in host.books) {
            val json = JSONObject().put("id", book.id).put("title", book.title.ifBlank { book.name })
                .put("author", book.author).put("kind", book.kind).put("count", book.catalogueCount)
                .put("added", book.addedAt).put("ci", book.catalogueIndex(book.lastCi)).put("ratio", book.lastRatio)
            val cover = File(Books.dirCovers(context), book.id + ".img")
            if (cover.isFile) {
                val key = "cover-${android.net.Uri.encode(book.id)}-${cover.lastModified()}-${cover.length()}.jpg"
                files[key] = cover
                json.put("cover", key)
            }
            list.put(json)
        }
        covers = files
        val style = JSONObject.quote(Prefs.get(context).shelfTheme)
        evaluateJavascript("window.atlas?.mount($style, $list)", null)
        pending?.let { focusBook(it) }
    }

    fun back(callback: (Boolean) -> Unit) {
        if (!ready || disposed) callback(false)
        else evaluateJavascript("window.atlas.back()") { callback(it == "true") }
    }
    fun guide() { if (ready) evaluateJavascript("window.atlas?.guide()", null) }
    fun pauseScene(paused: Boolean) {
        if (ready && !disposed) evaluateJavascript("window.atlas?.pause($paused)", null)
    }
    override fun focusBook(id: String) {
        pending = if (ready) null else id
        if (ready) evaluateJavascript("window.atlas?.focus(${JSONObject.quote(id)})", null)
    }
    fun close() {
        disposed = true
        host.hideShelfControls(false)
        removeJavascriptInterface("NativeShelf")
        destroy()
    }
}
