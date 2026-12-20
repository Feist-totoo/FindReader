package com.quark.reader

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import java.io.File
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.zip.ZipInputStream

object LocalBookImport {
    private val worker = Executors.newSingleThreadExecutor()
    fun name(ctx: Context, uri: Uri): String = ctx.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
        if (it.moveToFirst()) it.getString(0) else null
    } ?: uri.lastPathSegment.orEmpty()
    fun validate(names: List<String>) {
        require(names.isNotEmpty() && names.size <= 9) { "一次请选择 1–9 本 TXT / EPUB，或一个 ZIP" }
        if (names.any { it.endsWith(".zip", true) }) require(names.size == 1) { "ZIP 请单独选择，一次一个" }
        require(names.all { it.substringAfterLast('.').lowercase() in listOf("txt", "epub", "zip") }) { "仅支持 TXT、EPUB 或 ZIP" }
    }
    fun start(context: Context, uris: List<Uri>, progress: (String) -> Unit, done: (String) -> Unit) {
        val ctx = context.applicationContext; val main = Handler(Looper.getMainLooper())
        worker.execute {
            val temp = File(ctx.cacheDir, "import-${UUID.randomUUID()}").apply { mkdirs() }
            val errors = mutableListOf<String>(); var success = 0
            try {
                val names = uris.map { name(ctx, it) }; validate(names)
                val entries = mutableListOf<Pair<Uri,String>>()
                if (names.singleOrNull()?.endsWith(".zip", true) == true) {
                    var total = 0L; var count = 0
                    ZipInputStream(ctx.contentResolver.openInputStream(uris[0]) ?: error("无法打开 ZIP")).use { zip ->
                        while (true) {
                            val entry = zip.nextEntry ?: break
                            require(++count <= 10000) { "ZIP 条目超过 10000" }
                            val keep = !entry.isDirectory && entry.name.substringAfterLast('.').lowercase() in listOf("txt", "epub")
                            // Never use an archive path on disk. Names are display labels only.
                            val target = if (keep) File(temp, "${entries.size}.${entry.name.substringAfterLast('.')}") else null
                            var size = 0L
                            val output = target?.outputStream()
                            try {
                                val buffer = ByteArray(32768)
                                while (true) {
                                    val n = zip.read(buffer); if (n < 0) break
                                    size += n; total += n
                                    require(size <= 128L * 1024 * 1024 && total <= 512L * 1024 * 1024) { "解压内容过大（单项 128 MB，总计 512 MB）" }
                                    output?.write(buffer,0,n)
                                }
                            } finally { output?.close() }
                            if (target != null) entries.add(Uri.fromFile(target) to entry.name.replace('\\','/').substringAfterLast('/'))
                        }
                    }
                    require(entries.isNotEmpty()) { "ZIP 中没有 TXT 或 EPUB" }
                } else entries.addAll(uris.zip(names))
                entries.forEachIndexed { index, (uri, name) ->
                    main.post { progress("正在导入 ${index+1}/${entries.size} · $name") }
                    val latch = CountDownLatch(1)
                    val callback = object : Books.ImportCallback {
                        override fun onHeadReady(id: String) {}
                        override fun onDone(id: String, ok: Boolean) {
                            if (ok) success++ else { Books.removeMeta(ctx,id); errors.add(name) }
                            latch.countDown()
                        }
                    }
                    if(name.endsWith(".epub",true)) Books.importEpub(ctx,uri,name,callback) else Books.importTxt(ctx,uri,name,callback)
                    latch.await()
                }
            } catch(e: Exception) { errors.add(e.message ?: "导入失败") }
            finally { temp.deleteRecursively() }
            main.post { done("已导入 $success 本" + if(errors.isEmpty()) "" else "\n失败：${errors.joinToString("、")}") }
        }
    }
}
