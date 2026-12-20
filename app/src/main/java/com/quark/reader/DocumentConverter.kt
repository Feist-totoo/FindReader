package com.quark.reader

import android.annotation.SuppressLint
import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.webkit.*
import java.io.File
import java.io.OutputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** One local worker per document. Never load document markup in the WebView. */
internal class DocumentConverter(private val ctx: Context, private val dir: File, private val label: String) {
    private val ready = CountDownLatch(1)
    private val main = Handler(Looper.getMainLooper())
    private val output = mutableListOf<Pair<Uri,String>>()
    private val notices = mutableListOf<String>()
    private var writer: OutputStream? = null
    private var pending: Pair<Uri,String>? = null
    private var total = 0L
    private var view: WebView? = null
    private var problem: String? = null
    @Volatile private var stopped = false

    @JavascriptInterface fun name() = label
    @JavascriptInterface @Synchronized fun begin(name: String) {
        check(!stopped && writer == null && output.size < 10000)
        val leaf = name.substringAfterLast('/').substringAfterLast('\\').takeLast(255)
        require(leaf.substringAfterLast('.').lowercase() in setOf("txt","epub"))
        val file = File.createTempFile("book-", ".part",dir)
        pending = Uri.fromFile(file) to leaf
        writer = file.outputStream().buffered()
    }
    @JavascriptInterface @Synchronized fun write(encoded: String) {
        check(!stopped && encoded.length <= 45000)
        val bytes = Base64.decode(encoded,Base64.NO_WRAP)
        total += bytes.size
        require(total <= 160L * 1024 * 1024)
        writer!!.write(bytes)
    }
    @JavascriptInterface @Synchronized fun end() {
        check(!stopped)
        writer!!.close()
        writer = null
        output.add(pending!!)
        pending = null
    }
    @JavascriptInterface @Synchronized fun warn(message: String) { if(notices.size < 12) notices.add(message.take(220)) }
    @JavascriptInterface @Synchronized fun fail(message: String) {
        if (!stopped) { problem = message.take(220); done() }
    }
    @JavascriptInterface @Synchronized fun done() { stopped = true; ready.countDown() }

    @SuppressLint("SetJavaScriptEnabled")
    private fun launch(input: File) {
        if (stopped) return
        val page = WebView(ctx)
        view = page
        page.settings.apply {
            javaScriptEnabled = true
            allowContentAccess = false
            allowFileAccess = false
            blockNetworkLoads = true
        }
        page.webViewClient = object : WebViewClient(){
            override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest) = true
            override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest): WebResourceResponse {
                val resource = when(r.url.toString()) {
                    "$ROOT/" -> "text/html" to "bridge.html"
                    "$ROOT/relay.js" -> "text/javascript" to "relay.js"
                    "$ROOT/convert.js" -> "text/javascript" to "convert.js"
                    "$ROOT/input" -> return WebResourceResponse("application/octet-stream",null,input.inputStream())
                    else -> return WebResourceResponse("text/plain","utf-8",null)
                }
                return WebResourceResponse(resource.first,"utf-8",ctx.assets.open("documents/"+resource.second))
            }
            override fun onRenderProcessGone(v: WebView, detail: RenderProcessGoneDetail): Boolean {
                fail("文档过大或解析进程退出，请分卷后重试")
                return true
            }
        }
        page.addJavascriptInterface(this,"Host")
        page.loadUrl("$ROOT/")
    }
    fun extract(uri: Uri, warnings: MutableList<String>): List<Pair<Uri,String>> {
        val input = File.createTempFile("source-", ".bin",dir)
        try {
            val limit = if(label.endsWith(".doc",true)) 24 else 64
            ctx.contentResolver.openInputStream(uri)!!.buffered().use { src ->
                input.outputStream().use { out ->
                    val b=ByteArray(65536)
                    var bytes=0L
                    while(true){
                        val n=src.read(b)
                        if(n<0)break
                        bytes+=n
                        require(bytes<=limit*1024L*1024){"文件超过 $limit MiB，请分卷或先解压"}
                        out.write(b,0,n)
                    }
                    require(bytes>0){"文件为空"}
                }
            }
            main.post { try { launch(input) } catch (_: Exception) { fail("无法启动系统 WebView") } }
            if(!ready.await(110,TimeUnit.SECONDS)) fail("解析超时，请尝试减小文件")
            warnings.addAll(notices)
            problem?.let { if(output.isEmpty())error(it) else warnings.add("$label · $it") }
            check(output.isNotEmpty()){"未提取到正文"}
            return output.toList()
        } finally {
            synchronized(this){ stopped=true; writer?.close() }
            main.post { view?.destroy(); view=null }
            input.delete()
        }
    }
    companion object { private const val ROOT = "https://reader.invalid" }
}
