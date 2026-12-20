package com.quark.reader

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import java.io.File
import java.nio.charset.Charset
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.zip.ZipInputStream

object LocalBookImport {
    private val worker = Executors.newSingleThreadExecutor()
    private val formats = setOf("txt","epub","pdf","doc","docx")
    private fun ext(name:String) = name.substringAfterLast('.', "").lowercase()
    fun name(ctx: Context, uri: Uri): String {
        if(uri.scheme=="file")return uri.lastPathSegment.orEmpty()
        val label = ctx.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
            if (it.moveToFirst()) it.getString(0) else null
        } ?: uri.lastPathSegment.orEmpty()
        if (ext(label) in formats + setOf("zip","rar")) return label
        val suffix = when(ctx.contentResolver.getType(uri)) {
            "application/pdf" -> "pdf"
            "application/msword" -> "doc"
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document" -> "docx"
            "text/plain" -> "txt"
            "application/epub+zip" -> "epub"
            "application/zip","application/x-zip-compressed" -> "zip"
            "application/x-rar-compressed","application/vnd.rar" -> "rar"
            else -> return label
        }
        return "$label.$suffix"
    }
    fun validate(names: List<String>) {
        require(names.size in 1..9) { "一次请选择 1–9 本书，或一个 ZIP / RAR" }
        require(names.size==1 || names.none { ext(it) in setOf("zip","rar") }) { "压缩包请单独选择，一次一个" }
        require(names.all { ext(it) in formats + setOf("zip","rar") }) { "支持 TXT、EPUB、DOC、DOCX、PDF、ZIP 和 RAR" }
    }
    private fun unzip(ctx: Context, uri: Uri, temp: File, charset: Charset): List<Pair<Uri,String>> {
        val entries = mutableListOf<Pair<Uri,String>>()
        val buffer = ByteArray(65536)
        var count = 0
        var total = 0L
        val input = ctx.contentResolver.openInputStream(uri) ?: error("无法打开 ZIP")
        ZipInputStream(input.buffered(),charset).use { zip ->
            while (true) {
                val entry = zip.nextEntry ?: break
                check(++count <= 10000) { "ZIP 条目超过 10000" }
                val path = entry.name.replace('\\','/')
                val leaf = path.substringAfterLast('/')
                val keep = !entry.isDirectory && ext(leaf) in formats && !leaf.startsWith("~$") &&
                    path.split('/').none { it==".." || it=="__MACOSX" || it.startsWith("._") } && !leaf.startsWith(".")
                // Never use archive paths for filesystem writes, even with duplicate names.
                val target = if (keep) File(temp,"item-$count.bin") else null
                var size = 0L
                target?.outputStream().use { out ->
                    while (true) {
                        val n = zip.read(buffer)
                        if (n < 0) break
                        size += n
                        total += n
                        check(size <= 128L*1024*1024 && total <= 512L*1024*1024) {
                            "ZIP 解压超限，单项 128 MiB，合计 512 MiB"
                        }
                        out?.write(buffer,0,n)
                    }
                }
                if (target != null) entries.add(Uri.fromFile(target) to leaf)
            }
        }
        check(entries.isNotEmpty()) { "ZIP 中没有可导入的文件" }
        return entries
    }

    private fun add(ctx: Context, uri: Uri, label: String): Boolean {
        val latch = CountDownLatch(1)
        var success = false
        val callback = object : Books.ImportCallback {
            override fun onHeadReady(id: String) {}
            override fun onDone(id: String, ok: Boolean) {
                success = ok
                latch.countDown()
            }
        }
        if (ext(label) == "epub") Books.importEpub(ctx,uri,label,callback)
        else Books.importTxt(ctx,uri,label,callback)
        latch.await()
        return success
    }

    fun start(context: Context, uris: List<Uri>, progress: (String) -> Unit, done: (String) -> Unit) {
        val ctx = context.applicationContext
        val main = Handler(Looper.getMainLooper())
        worker.execute {
            val temp = File(ctx.cacheDir,"import-"+UUID.randomUUID()).apply { mkdirs() }
            val errors = mutableListOf<String>()
            var success = 0
            fun report(label: String, e: Exception) {
                val why = when (e) {
                    is java.util.zip.ZipException -> "ZIP 损坏、加密或不支持此压缩方式"
                    is SecurityException -> "没有读取权限，请重新选择文件"
                    is java.io.FileNotFoundException -> "文件不存在或不可访问"
                    else -> e.message?.take(110) ?: "读取失败"
                }
                if (errors.size < 12) errors.add("$label · $why")
            }
            try {
                require(uris.size in 1..9) { "一次最多选择 9 本书" }
                val named = uris.mapNotNull { uri ->
                    try { uri to name(ctx,uri) } catch(e:Exception) { report("文件",e);null }
                }
                val valid = named.filter { (_,label) ->
                    val keep = ext(label) in formats + setOf("zip","rar")
                    if (!keep) report(label,IllegalArgumentException("不支持该格式"))
                    keep
                }
                if (valid.isNotEmpty()) validate(valid.map { it.second })
                val entries = if (valid.singleOrNull()?.second?.endsWith(".zip",true)==true) {
                    val uri = valid.single().first
                    main.post { progress("正在解压 ZIP") }
                    try { unzip(ctx,uri,temp,Charsets.UTF_8) }
                    catch (_: IllegalArgumentException) {
                        // Older Chinese Windows ZIP tools sometimes store names using GBK.
                        unzip(ctx,uri,temp,Charset.forName("GB18030"))
                    }
                } else valid
                for ((index,entry) in entries.withIndex()) {
                    val (uri,label) = entry
                    main.post { progress((index+1).toString()+" / "+entries.size+"　"+label) }
                    val items = try {
                        if (ext(label) in setOf("pdf","doc","docx","rar"))
                            DocumentConverter(ctx,temp,label).extract(uri,errors)
                        else listOf(entry)
                    } catch(e:Exception) { report(label,e);continue }
                    for ((source,title) in items) {
                        try {
                            if (items.size>1) main.post { progress("正在添加 $title") }
                            if (add(ctx,source,title)) success++
                            else report(title,IllegalArgumentException("文件损坏、受保护或没有可读正文"))
                        } catch(e:Exception) { report(title,e) }
                    }
                }
            } catch(e:Exception) { report("导入",e) }
            finally { temp.deleteRecursively() }
            main.post { done("已添加 $success 本"+if(errors.isEmpty()) "" else "\n"+errors.take(12).joinToString("\n")) }
        }
    }
}
