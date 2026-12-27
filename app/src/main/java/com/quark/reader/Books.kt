package com.quark.reader

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedOutputStream
import java.io.DataOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.io.RandomAccessFile
import java.util.concurrent.Executors

/**
 * 书籍仓库：TXT 流式导入 / EPUB 解析 / 章节索引缓存 / 按章读取 / 位置恢复
 *   files/books/<id>.txt   全书规范化章节 UTF-8
 *   files/cache/<id>.json  索引 {version,title,author,chapters:[{t,o,l}]}
 *   files/covers/<id>.img  自定义封面
 */
object Books {
    const val INDEX_VERSION = 2

    private val CH_RE = Regex(
        """^\s*(?:""" +
            """(?:正文\s*)?第\s*[0-9零〇一二两三四五六七八九十百千万壹贰叁肆伍陆柒捌玖拾佰仟]{1,16}\s*[章节回卷集部篇季话幕讲折]""" +
            """|(?:卷|Chapter|CHAPTER|Part|PART|Section|SECTION)\s*[0-9零〇一二两三四五六七八九十百千万IVXLCDM]{1,12}""" +
            """|(?:序章|序言|序幕|楔子|引子|前言|尾声|终章|大结局|后记|番外|完本感言|上架感言|附录)""" +
            """|[0-9]{1,5}[\.、\s　]+[\u4e00-\u9fa5A-Za-z0-9《》（）()“”"'\-—_]{1,40}""" +
            """)(?:[\s 　:：\-─—·.、，_｜|/／(\[（【][^。！？；]{0,50})?\s*$"""
    )

    private val SUB_HEADING_RE = Regex(
        """^\s*(?:""" +
            """(?:[一二三四五六七八九十百千万]{1,6}[、.．\s　]+[\u4e00-\u9fa5A-Za-z0-9]{1,28})""" +
            """|(?:【[^】]{1,28}】)""" +
            """|(?:（[一二三四五六七八九十0-9]{1,4}）\s*[\u4e00-\u9fa5A-Za-z0-9]{0,24})""" +
            """)\s*$"""
    )

    private val RE_TITLE = Regex("""^\s*(?:书名|书\s*名)[：:]\s*(.+)$""")
    private val RE_AUTHOR = Regex("""^\s*作者[：:]\s*(.+)$""")
    private val io = Executors.newSingleThreadExecutor { r -> Thread(r, "books-io").apply { isDaemon = true } }
    private val main by lazy { Handler(Looper.getMainLooper()) }
    private val SPINE_COLORS = intArrayOf(
        0xFF8C4A32.toInt(), 0xFF3E5A44.toInt(), 0xFF324A66.toInt(), 0xFF9C6B3C.toInt(),
        0xFF8A713C.toInt(), 0xFF5C4128.toInt(), 0xFF6B4A56.toInt(), 0xFF2F5550.toInt()
    )

    fun isChapterTitleLine(line: String): Boolean {
        val trimmed = line.trim()
        if (trimmed.isEmpty() || trimmed.length > 64) return false
        return CH_RE.matches(trimmed)
    }

    fun isSubHeadingLine(line: String): Boolean {
        val trimmed = line.trim()
        if (trimmed.isEmpty() || trimmed.length > 42) return false
        return isChapterTitleLine(trimmed) || SUB_HEADING_RE.matches(trimmed)
    }

    class Chapter(val title: String, val offset: Long, val len: Int, val pictures: List<EpubPicture> = emptyList(),
                  val showHeading: Boolean = true) {
        val displayHeading get() = if (showHeading) title else ""
        fun isGallery(text: String) = pictures.isNotEmpty() && text.all { it.isWhitespace() || it == '\uFFFC' }
    }

    class SearchHit(val chapterIndex: Int, val charOffsetInChapter: Int, val matchLength: Int, val snippet: String)

    class Meta(
        var id: String, var name: String, var title: String, var author: String,
        var kind: String, var totalChars: Long, var chapterCount: Int,
        var parsed: Boolean, var addedAt: Long,
    ) {
        // Storage can be replaced atomically without changing the public book ID.
        var storageId = id
        var epubDigest = ""
        var toc = emptyList<Int>()
        val catalogueCount get() = toc.size.takeIf { it > 0 } ?: chapterCount
        fun catalogueIndex(ci: Int): Int {
            if (toc.isEmpty()) return ci
            val i = toc.binarySearch(ci)
            return if (i >= 0) i else (-i - 2).coerceAtLeast(0)
        }
        var lastCi = 0
        var lastRatio = 0f
        var lastCharOffset = -1
        fun toJSON() = JSONObject()
            .put("id", id).put("name", name).put("title", title).put("author", author)
            .put("kind", kind).put("total", totalChars).put("chapters", chapterCount)
            .put("parsed", parsed).put("added", addedAt)
            .put("ci", lastCi).put("ratio", lastRatio.toDouble())
            .put("charOffset", lastCharOffset)
            .apply {
                if (storageId != id) put("storageId", storageId)
                if (epubDigest.isNotEmpty()) put("epubDigest", epubDigest)
                if (toc.isNotEmpty()) put("toc", JSONArray(toc))
            }

        companion object {
            fun fromJSON(o: JSONObject) = Meta(
                o.optString("id"), o.optString("name"), o.optString("title"),
                o.optString("author"), o.optString("kind", "txt"), o.optLong("total"),
                o.optInt("chapters"), o.optBoolean("parsed", true), o.optLong("added")
            ).apply {
                storageId = o.optString("storageId").takeIf { it.matches(Regex("[0-9a-f-]{36}")) } ?: id
                epubDigest = o.optString("epubDigest")
                o.optJSONArray("toc")?.let { a ->
                    toc = (0 until a.length()).map { a.optInt(it, -1) }.filter { it in 0 until chapterCount }.distinct().sorted()
                }
                lastCi = o.optInt("ci", 0)
                lastRatio = o.optDouble("ratio", 0.0).toFloat()
                lastCharOffset = o.optInt("charOffset", -1)
            }
        }
    }

    class Handle(private val ctx: Context, val meta: Meta) {
        val file = File(dirBooks(ctx), meta.storageId + ".txt")
        private var raf: RandomAccessFile? = null
        var chapters: MutableList<Chapter> = mutableListOf()
            private set
        val catalogue: List<Int> get() = meta.toc.ifEmpty { chapters.indices.toList() }
        fun adjacent(ci: Int, delta: Int): Int {
            if (meta.toc.isEmpty()) return ci + delta
            val current = meta.catalogueIndex(ci)
            return meta.toc.getOrNull(if (ci < meta.toc.first() && delta > 0) 0 else current + delta) ?: -1
        }
        var prefix = longArrayOf(0)
            private set
        var totalChars = 0L
            private set
        private var chapterUrls = emptyList<String>()
        var savedAnchor: ReadingAnchor? = null
            private set
        val title get() = meta.title
        val author get() = meta.author

        init {
            reloadIndex()
            val prog = Prefs.get(ctx).readProgress(meta.id)
            if (prog != null) {
                meta.lastCi = prog.optInt("ci", meta.lastCi)
                meta.lastRatio = prog.optDouble("ratio", meta.lastRatio.toDouble()).toFloat()
                meta.lastCharOffset = prog.optInt("charOffset", meta.lastCharOffset)
                val url = prog.optString("chapterUrl")
                val index = if (url.isBlank()) -1 else chapterUrls.indexOf(url)
                if (index >= 0) {
                    meta.lastCi = index
                } else if (url.isNotBlank()) {
                    meta.lastCharOffset = -1
                    meta.lastRatio = 0f
                }
            }
            if (meta.lastCi in chapters.indices && meta.lastCharOffset >= 0) {
                savedAnchor = ReadingAnchor(
                    meta.lastCi, meta.lastCharOffset,
                    firstLineTopOffsetPx = prog?.optInt("lineOffsetPx", Int.MIN_VALUE)?.takeUnless { it == Int.MIN_VALUE },
                    inBody = prog?.optBoolean("inBody", meta.lastCharOffset > 0) ?: (meta.lastCharOffset > 0)
                )
            }
        }

        fun reloadIndex(): Int {
            if (meta.kind == "online") {
                val onlineChapters = OnlineBooks.get(ctx, meta.id)?.chapters.orEmpty()
                chapterUrls = onlineChapters.map { it.url }
                chapters = onlineChapters.map { Chapter(it.title, 0, 1) }.toMutableList()
                prefix = LongArray(chapters.size + 1) { it.toLong() }; totalChars = chapters.size.toLong()
                return chapters.size
            }
            val idx = File(dirCache(ctx), meta.storageId + ".json")
            if (!idx.exists()) return chapters.size
            try {
                val list = mutableListOf<Chapter>()
                val ver = readIndex(idx, list::add)
                if (ver < INDEX_VERSION && meta.kind == "txt" && file.exists()) {
                    rebuildTxtIndexInPlace(idx, meta.name)
                    list.clear()
                    readIndex(idx, list::add)
                }
                val pre = LongArray(list.size + 1)
                list.forEachIndexed { i, ch -> pre[i + 1] = pre[i] + ch.len }
                chapters = list
                prefix = pre
                totalChars = pre.last()
                meta.totalChars = totalChars
                meta.chapterCount = list.size
            } catch (e: Exception) {
                Log.e("Books", "reloadIndex", e)
            }
            return chapters.size
        }

        private fun rebuildTxtIndexInPlace(idx: File, defaultName: String) {
            try {
                val tmpOut = File(file.parentFile, file.name + ".rebuild")
                parseAndWriteNormalizedTxt(file.inputStream(), tmpOut, idx, defaultName)
                if (tmpOut.exists() && tmpOut.length() > 0) {
                    synchronized(this) { raf?.close(); raf = null }
                    tmpOut.copyTo(file, overwrite = true)
                    tmpOut.delete()
                }
            } catch (e: Exception) {
                Log.e("Books", "rebuildTxtIndexInPlace", e)
            }
        }

        fun chapterText(ci: Int): String {
            if (meta.kind == "online") return OnlineBooks.text(ctx, meta.id, ci)
            if (ci < 0 || ci >= chapters.size) return ""
            val ch = chapters[ci]
            if (ch.len <= 0) return ""
            val buf = ByteArray(ch.len)
            synchronized(this) {
                if (raf == null) raf = RandomAccessFile(file, "r")
                val safeOffset = ch.offset.coerceIn(0L, file.length().coerceAtLeast(0L))
                val avail = (file.length() - safeOffset).coerceIn(0L, Int.MAX_VALUE.toLong()).toInt()
                val toRead = ch.len.coerceAtMost(avail)
                if (toRead <= 0) return ""
                raf!!.seek(safeOffset)
                raf!!.readFully(buf, 0, toRead)
                return String(buf, 0, toRead, Charsets.UTF_8)
            }
        }

        /**
         * 在全书中从 (startChapter, startCharOffset) 开始向后查找关键词（不区分大小写，支持循环到开头）
         */
        fun findNext(keyword: String, startChapter: Int, startCharOffset: Int, wrapAround: Boolean = true): SearchHit? {
            val q = keyword.trim()
            if (q.isEmpty() || chapters.isEmpty()) return null
            val totalCh = chapters.size
            val safeStartCh = startChapter.coerceIn(0, totalCh - 1)

            // 1. 搜索当前章节 startCharOffset 之后的内容，以及后续章节
            for (ci in safeStartCh until totalCh) {
                if (Thread.currentThread().isInterrupted) return null
                val text = if (meta.kind == "online") OnlineBooks.cached(ctx, meta.id, ci).orEmpty() else chapterText(ci)
                val fromIdx = if (ci == safeStartCh) startCharOffset.coerceAtLeast(0) else 0
                if (fromIdx <= text.length) {
                    val idx = text.indexOf(q, fromIdx, ignoreCase = true)
                    if (idx >= 0) {
                        return buildHit(ci, text, idx, q.length)
                    }
                }
            }
            // 2. 如允许循环，从第 0 章搜到 safeStartCh 的 startCharOffset 之前
            if (wrapAround) {
                for (ci in 0..safeStartCh) {
                    if (Thread.currentThread().isInterrupted) return null
                    val text = if (meta.kind == "online") OnlineBooks.cached(ctx, meta.id, ci).orEmpty() else chapterText(ci)
                    val idx = text.indexOf(q, 0, ignoreCase = true)
                    if (idx >= 0 && (ci < safeStartCh || idx < startCharOffset || startCharOffset < 0)) {
                        return buildHit(ci, text, idx, q.length)
                    }
                }
            }
            return null
        }

        private fun buildHit(ci: Int, text: String, idx: Int, len: Int): SearchHit {
            val snipStart = (idx - 12).coerceAtLeast(0)
            val snipEnd = (idx + len + 18).coerceAtMost(text.length)
            val snippet = text.substring(snipStart, snipEnd).replace("\n", " ").replace("\uFFFC", "〔插图〕")
            return SearchHit(ci, idx, len, snippet)
        }

        fun close() { synchronized(this) { raf?.close(); raf = null } }

        fun saveProgress(anchor: ReadingAnchor, ratio: Float, ratioOnly: Boolean = false): Boolean {
            val ci = anchor.chapterIndex
            if (ci !in chapters.indices) return false
            if (meta.kind == "online" && OnlineBooks.cached(ctx, meta.id, ci) == null) return false
            val offset = if (ratioOnly) -1 else anchor.primaryCharOffset
            val progress = ratio.coerceIn(0f, 1f)
            if (meta.kind == "online" && !OnlineBooks.isAdded(ctx, meta.id)) {
                meta.lastCi = ci
                meta.lastRatio = progress
                meta.lastCharOffset = offset
                return true
            }
            Prefs.get(ctx).writeProgress(
                meta.id, ci, 0, progress, offset,
                anchor.firstLineTopOffsetPx.takeUnless { ratioOnly }, anchor.inBody && !ratioOnly, chapterUrls.getOrNull(ci)
            )
            return true
        }

        fun progress(ci: Int, ratio: Float): Float {
            if (chapters.isEmpty() || totalChars <= 0L) return 0f
            val c = ci.coerceIn(0, chapters.size - 1)
            return ((prefix[c] + ratio.coerceIn(0f, 1f) * chapters[c].len) / totalChars).toFloat().coerceIn(0f, 1f)
        }
    }

    fun dirBooks(ctx: Context) = File(ctx.filesDir, "books").apply { mkdirs() }
    fun illustrations(ctx: Context, id: String) = File(dirBooks(ctx), "$id.images")
    fun dirCache(ctx: Context) = File(ctx.filesDir, "cache").apply { mkdirs() }
    fun dirCovers(ctx: Context) = File(ctx.filesDir, "covers").apply { mkdirs() }
    fun dirFonts(ctx: Context) = File(ctx.filesDir, "fonts").apply { mkdirs() }
    fun dirThemes(ctx: Context) = File(ctx.filesDir, "themes").apply { mkdirs() }

    fun listMeta(ctx: Context): MutableList<Meta> {
        val arr = Prefs.get(ctx).bookList()
        val out = mutableListOf<Meta>()
        for (i in 0 until arr.length()) {
            val m = Meta.fromJSON(arr.getJSONObject(i))
            val prog = Prefs.get(ctx).readProgress(m.id)
            if (prog != null) {
                m.lastCi = prog.optInt("ci", m.lastCi)
                m.lastRatio = prog.optDouble("ratio", m.lastRatio.toDouble()).toFloat()
                m.lastCharOffset = prog.optInt("charOffset", m.lastCharOffset)
            }
            out.add(m)
        }
        return out
    }

    fun persistList(ctx: Context, list: List<Meta>) {
        val arr = JSONArray(); list.forEach { arr.put(it.toJSON()) }
        Prefs.get(ctx).saveBookList(arr)
    }

    @Synchronized fun upsertMeta(ctx: Context, m: Meta) {
        val list = listMeta(ctx).filter { it.id != m.id }.toMutableList()
        list.add(m); persistList(ctx, list)
    }

    fun removeMeta(ctx: Context, id: String) {
        val storage = synchronized(this) {
            val list = listMeta(ctx)
            persistList(ctx, list.filter { it.id != id })
            list.firstOrNull { it.id == id }?.storageId ?: id
        }
        removeFiles(ctx, storage)
        File(dirCovers(ctx), "$id.img").delete()
        Prefs.get(ctx).clearBookData(id)
        if (id.startsWith("net_")) OnlineBooks.remove(ctx, id)
    }

    internal fun removeFiles(ctx: Context, storage: String) {
        File(dirBooks(ctx), "$storage.txt").delete()
        File(dirCache(ctx), "$storage.json").delete()
        if (storage.matches(Regex("[0-9a-fA-F-]{36}"))) illustrations(ctx, storage).deleteRecursively()
    }

    fun open(ctx: Context, id: String): Handle? =
        (listMeta(ctx).firstOrNull { it.id == id } ?: OnlineBooks.get(ctx, id)?.meta)?.let { Handle(ctx, it) }

    /* ============ TXT 流式导入与章节精确偏移写出 ============ */
    interface ImportCallback { fun onHeadReady(id: String); fun onDone(id: String, ok: Boolean) }

    internal fun parseAndWriteNormalizedTxt(ins: InputStream, out: File, idx: File, defaultName: String): Pair<String, String> {
        var count = 0
        var title = ""
        var author = ""
        var heading: String? = null
        var part = 1
        var offset = 0L
        var number = 0
        val body = StringBuilder()
        ins.use { input ->
            idx.bufferedWriter().use { index ->
                index.write("""{"version":$INDEX_VERSION,"chapters":[""")
                out.outputStream().buffered(65536).use { output ->
                    fun flush() {
                        val name = heading ?: return
                        val text = body.toString().trim()
                        body.clear()
                        if (text.isEmpty() && name == "前言") return
                        require(count < 60000) { "章节数超过 60000" }
                        val bytes = text.ifEmpty { "（本章无正文）" }.toByteArray()
                        output.write(bytes)
                        if (count++ > 0) index.write(",")
                        index.write(JSONObject().put("t", if (part == 1) name else "$name · $part")
                            .put("o", offset).put("l", bytes.size).toString())
                        offset += bytes.size
                    }
                    TxtStream.read(input) { line, continuation ->
                        if (!continuation) number++
                        val s = line.trim()
                        if (!continuation && number <= 60 && s.length <= 512) {
                            if (title.isEmpty()) RE_TITLE.find(s)?.let { title = it.groupValues[1].trim() }
                            if (author.isEmpty()) RE_AUTHOR.find(s)?.let { author = it.groupValues[1].trim() }
                            if (heading == null && number <= 10 && (RE_TITLE.matches(s) || RE_AUTHOR.matches(s))) return@read
                        }
                        if (!continuation && isChapterTitleLine(s)) {
                            flush()
                            heading = s
                            part = 1
                        } else if (heading != null || s.isNotEmpty()) {
                            if (heading == null) heading = "前言"
                            if (body.isNotEmpty() && body.length + s.length + 1 > TxtStream.LIMIT) {
                                flush()
                                part++
                            }
                            if (!continuation && body.isNotEmpty()) body.append('\n')
                            body.append(s)
                        }
                    }
                    flush()
                }
                require(count > 0) { "没有可读正文" }
                index.write("""],"title":${JSONObject.quote(title.ifEmpty { defaultName })},"author":${JSONObject.quote(author.ifEmpty { "佚名" })}}""")
            }
        }
        return title.ifEmpty { defaultName } to author.ifEmpty { "佚名" }
    }

    fun importTxt(ctx: Context, uri: Uri, displayName: String, cb: ImportCallback?): Meta {
        val id = java.util.UUID.randomUUID().toString()
        val base = displayName.substringBeforeLast('.')
        val meta = Meta(id, base, "", "", "txt", 0, 0, false, System.currentTimeMillis())
        // Publish only after the body and index are complete, even if the app is killed mid-import.
        io.execute {
            var ok = true
            try {
                val ins = ctx.contentResolver.openInputStream(uri) ?: error("open fail")
                val (t, a) = parseAndWriteNormalizedTxt(ins, File(dirBooks(ctx), "$id.txt"), File(dirCache(ctx), "$id.json"), base)
                require(File(dirBooks(ctx), "$id.txt").length()>0L)
                meta.title = t.ifEmpty { base }; meta.author = a.ifEmpty { "佚名" }
                fillMetaFromIndex(ctx, meta)
                meta.parsed = true; upsertMeta(ctx, meta)
            } catch (e: Exception) { ok = false; removeMeta(ctx, id); Log.e("Books", "importTxt", e) }
            val finalOk = ok
            main.post { cb?.onDone(id, finalOk) }
        }
        return meta
    }

    /** 欢迎说明书（assets/welcome.txt，走同一导入管线，作为一本书展示） */
    fun importWelcomeIfNeeded(ctx: Context, cb: ImportCallback?) {
        if (listMeta(ctx).isNotEmpty()) return
        val id = "welcome"
        val meta = Meta(id, "欢迎使用", "", "", "txt", 0, 0, false, System.currentTimeMillis())
        upsertMeta(ctx, meta)
        io.execute {
            try {
                val (t, a) = parseAndWriteNormalizedTxt(
                    ctx.assets.open("welcome.txt"),
                    File(dirBooks(ctx), "$id.txt"),
                    File(dirCache(ctx), "$id.json"),
                    "欢迎使用·觅览阅读器"
                )
                meta.title = t.ifEmpty { "欢迎使用·觅览阅读器" }; meta.author = a.ifEmpty { "FindReader" }
                fillMetaFromIndex(ctx, meta)
                meta.parsed = true; upsertMeta(ctx, meta)
                main.post { cb?.onDone(id, true) }
            } catch (e: Exception) { Log.e("Books", "welcome", e) }
        }
    }

    private fun readIndex(file: File, emit: (Chapter) -> Unit): Int {
        var version = 1
        android.util.JsonReader(file.bufferedReader()).use { json ->
            json.beginObject()
            while (json.hasNext()) when (json.nextName()) {
                "version" -> version = json.nextInt()
                "chapters" -> {
                    json.beginArray()
                    while (json.hasNext()) {
                        var title = ""
                        var offset = 0L
                        var size = 0
                        var pictures = emptyList<EpubPicture>()
                        var showHeading = true
                        json.beginObject()
                        while (json.hasNext()) when (json.nextName()) {
                            "t" -> title = json.nextString()
                            "o" -> offset = json.nextLong()
                            "l" -> size = json.nextInt()
                            "showHeading" -> showHeading = json.nextBoolean()
                            "images" -> {
                                json.beginArray()
                                pictures = buildList {
                                    while (json.hasNext()) {
                                        json.beginArray()
                                        add(EpubPicture(json.nextInt(), json.nextInt(), json.nextInt(), json.hasNext() && json.nextBoolean()))
                                        json.endArray()
                                    }
                                }
                                json.endArray()
                            }
                            else -> json.skipValue()
                        }
                        json.endObject()
                        emit(Chapter(title, offset, size, pictures, showHeading))
                    }
                    json.endArray()
                }
                else -> json.skipValue()
            }
            json.endObject()
        }
        return version
    }

    private fun fillMetaFromIndex(ctx: Context, meta: Meta) {
        meta.chapterCount = 0
        meta.totalChars = 0L
        readIndex(File(dirCache(ctx), meta.id + ".json")) {
            meta.chapterCount++
            meta.totalChars += it.len
        }
    }

    /* ============ EPUB 导入 ============ */
    fun importEpub(ctx: Context, uri: Uri, displayName: String, cb: ImportCallback?): Meta {
        val id = java.util.UUID.randomUUID().toString()
        val base = displayName.substringBeforeLast('.')
        val meta = Meta(id, base, "", "", "epub", 0, 0, false, System.currentTimeMillis())
        // Publish only after the body and index are complete, even if the app is killed mid-import.
        io.execute {
            var ok = true
            try {
                val tmp = File(ctx.cacheDir, "$id.epub")
                val digest = java.security.MessageDigest.getInstance("SHA-256")
                ctx.contentResolver.openInputStream(uri)!!.use { ins ->
                    FileOutputStream(tmp).use { dst ->
                        val buffer = ByteArray(65536)
                        var bytes = 0L
                        while (true) {
                            val n = ins.read(buffer)
                            if (n < 0) break
                            bytes += n
                            require(bytes <= 128L * 1024 * 1024) { "EPUB 超过 128 MiB" }
                            digest.update(buffer,0,n)
                            dst.write(buffer,0,n)
                        }
                    }
                }
                meta.epubDigest = android.util.Base64.encodeToString(digest.digest(), android.util.Base64.NO_WRAP)
                java.util.zip.ZipFile(tmp).use { zip ->
                    var expanded=0L
                    require(zip.size()<=10000)
                    for (entry in zip.entries()) {
                        require(entry.size in 0L..(32L*1024*1024))
                        expanded+=entry.size
                        require(expanded<=256L*1024*1024)
                    }
                    val db = javax.xml.parsers.DocumentBuilderFactory.newInstance().run {
                        isNamespaceAware = true
                        isExpandEntityReferences = false
                        newDocumentBuilder().apply { setEntityResolver { _, _ -> org.xml.sax.InputSource(java.io.StringReader("")) } }
                    }
                    val cont = db.parse(zip.getInputStream(zip.getEntry("META-INF/container.xml")))
                    var opfPath = ""
                    for (i in 0 until cont.getElementsByTagName("*").length) {
                        val n = cont.getElementsByTagName("*").item(i)
                        if (n.nodeName.endsWith("rootfile")) { opfPath = n.attributes.getNamedItem("full-path").nodeValue; break }
                    }
                    val opf = db.parse(zip.getInputStream(zip.getEntry(opfPath)))
                    fun resolve(basePath: String, href: String): String {
                        val path = href.substringBefore('#').substringBefore('?')
                        val segments = java.util.ArrayDeque<String>()
                        val folder = if (path.startsWith('/')) "" else basePath.substringBeforeLast('/', "")
                        for (part in (folder + "/" + Uri.decode(path)).split('/')) {
                            when(part) {
                                "", "." -> Unit
                                ".." -> if (segments.isNotEmpty()) segments.removeLast()
                                else -> segments.addLast(part)
                            }
                        }
                        return segments.joinToString("/")
                    }
                    var title = ""; var author = ""
                    val ndl = opf.getElementsByTagName("*")
                    for (i in 0 until ndl.length) {
                        val n = ndl.item(i)
                        if (title.isEmpty() && n.nodeName.endsWith("title") && n.parentNode.nodeName.endsWith("metadata")) title = n.textContent.trim()
                        if (author.isEmpty() && n.nodeName.endsWith("creator")) author = n.textContent.trim()
                    }
                    val manifest = linkedMapOf<String, Triple<String, String, String>>()
                    for (i in 0 until ndl.length) {
                        val n = ndl.item(i)
                        if (n.nodeName.endsWith("item") && n.parentNode.nodeName.endsWith("manifest"))
                            manifest[n.attributes.getNamedItem("id").nodeValue] = Triple(
                                resolve(opfPath, n.attributes.getNamedItem("href").nodeValue),
                                n.attributes.getNamedItem("media-type")?.nodeValue ?: "",
                                n.attributes.getNamedItem("properties")?.nodeValue ?: ""
                            )
                    }
                    val spine = mutableListOf<String>()
                    for (i in 0 until ndl.length) {
                        val n = ndl.item(i)
                        if (n.nodeName.endsWith("itemref") && n.parentNode.nodeName.endsWith("spine"))
                            spine.add(n.attributes.getNamedItem("idref").nodeValue)
                    }
                    val out = File(dirBooks(ctx), "$id.txt")
                    val arr = JSONArray()
                    var off = 0L
                    if (spine.isEmpty()) {
                        val docs = manifest.filterValues { "html" in it.second && !it.third.contains("nav") }
                        spine.addAll(docs.keys.ifEmpty { manifest.filterValues { it.second.startsWith("image/") }.keys })
                    }
                    val tocId = opf.getElementsByTagNameNS("*", "spine").item(0)?.attributes?.getNamedItem("toc")?.nodeValue
                    val starts = EpubContents.read(zip, manifest, tocId, spine.mapNotNull { manifest[it]?.first }.toSet(), ::resolve)
                    val toc = mutableListOf<Int>()
                    var group = ""
                    val images = EpubImages(zip, illustrations(ctx, id), ::resolve)
                    require(spine.size <= 10000)
                    out.outputStream().buffered().use { dst ->
                        for (ref in spine) {
                            val m = manifest[ref] ?: continue
                            val section = images.read(m.first, m.second) ?: continue
                            val text = section.text
                            if (text.isEmpty()) continue
                            val gallery = section.pictures.isNotEmpty() && text.all { it.isWhitespace() || it == '\uFFFC' }
                            val label = starts[m.first]
                            val heading = section.heading?.takeIf { it.isNotBlank() && (text == it || text.startsWith(it + "\n")) }
                            val name = label ?: heading ?: section.pageTitle.takeIf { it.isNotBlank() && it != title }
                            if (label != null || starts.isEmpty()) {
                                toc.add(arr.length())
                                group = name.orEmpty()
                            }
                            val chapterName = name ?: group.ifBlank { if (gallery) "插图 ${arr.length()+1}" else "第${arr.length()+1}节" }
                            val show = !gallery && (heading != null || label != null || starts.isEmpty() && name != null)
                            // A short first sentence is still body text. Only strip an actual, repeated heading.
                            val content = if (heading == chapterName && text != heading)
                                text.substring(heading.length).trimStart() else text
                            var imageIndex = 0
                            var pos = 0
                            var part = 1
                            while (pos < content.length) {
                                var end = minOf(content.length, pos + TxtStream.LIMIT)
                                if (end < content.length) {
                                    val split = content.lastIndexOf('\n',end-1)
                                    if (split > pos + TxtStream.LIMIT/2) end=split+1
                                    if (content[end-1].isHighSurrogate()) end--
                                }
                                val chunk = content.substring(pos,end)
                                val pictures = JSONArray()
                                repeat(chunk.count { it == '\uFFFC' }) {
                                    val pic = section.pictures[imageIndex++]
                                    pictures.put(JSONArray().put(pic.number).put(pic.width).put(pic.height).apply { if (pic.note) put(true) })
                                }
                                val bytes = chunk.toByteArray(Charsets.UTF_8)
                                require(arr.length() < 60000 && off + bytes.size <= 256L*1024*1024)
                                dst.write(bytes)
                                arr.put(JSONObject().put("t", chapterName).put("showHeading", show && part == 1)
                                    .put("o", off).put("l", bytes.size)
                                    .apply { if (pictures.length() > 0) put("images", pictures) })
                                off += bytes.size
                                pos=end
                                part++
                            }
                        }
                    }
                    require(arr.length()>0) { "EPUB 没有可读正文" }
                    meta.title = title.ifEmpty { base }; meta.author = author.ifEmpty { "佚名" }
                    File(dirCache(ctx), "$id.json").writeText(
                        JSONObject()
                            .put("version", INDEX_VERSION)
                            .put("title", meta.title)
                            .put("author", meta.author)
                            .put("chapters", arr)
                            .toString()
                    )
                    meta.totalChars = off; meta.chapterCount = arr.length(); meta.parsed = true
                    meta.toc = toc.takeIf { it.size < arr.length() }.orEmpty()
                }
                EpubUpgrade.publish(ctx, meta)
            } catch (e: Exception) { ok = false; removeFiles(ctx,id); Log.e("Books", "importEpub", e) }
            finally { File(ctx.cacheDir,"$id.epub").delete() }
            val finalOk = ok
            main.post { cb?.onDone(meta.id, finalOk) }
        }
        return meta
    }

    fun spineColor(h: Int): Int = SPINE_COLORS[Math.floorMod(h, SPINE_COLORS.size)]
    fun hash(s: String): Int { var h = 5381; for (c in s) h = ((h shl 5) + h + c.code); return h }
}
