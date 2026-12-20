package com.quark.reader

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/** Unshelved previews live only in memory; persistent chapters are keyed by URL, not position. */
object OnlineBooks {
    data class Entry(val book: SourceBook, val chapters: List<SourceChapter>, val meta: Books.Meta)
    private val entries = ConcurrentHashMap<String, Entry>()
    private val texts = object : LinkedHashMap<String, String>(32, .75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String,String>?) = size > 32
    }
    private val errors = ConcurrentHashMap<String,String>()
    private val pending = ConcurrentHashMap.newKeySet<String>()
    private val worker = Executors.newFixedThreadPool(2)
    private val main = Handler(Looper.getMainLooper())
    private val epochs = CacheGenerations()
    fun generation(id: String) = epochs.current(id)
    private val listeners = mutableMapOf<Any, (String, Int, String?) -> Unit>()
    fun listen(owner: Any, callback: (String,Int,String?) -> Unit) { listeners[owner] = callback }
    fun unlisten(owner: Any) { listeners.remove(owner) }
    fun id(book: SourceBook) = "net_" + digest(book.source.id + book.url)
    private fun dir(ctx: Context,id: String) = File(ctx.filesDir,"online/$id")
    private fun key(id: String,ch: SourceChapter) = id + "/" + digest(ch.url)
    fun isAdded(ctx: Context,id: String) = Books.listMeta(ctx).any { it.id == id }
    fun prepare(ctx: Context, book: SourceBook, chapters: List<SourceChapter>): Entry {
        require(chapters.isNotEmpty()) { "目录为空" }
        val id=id(book)
        val meta=Books.listMeta(ctx).firstOrNull { it.id==id } ?: entries[id]?.meta ?: Books.Meta(id,book.title,book.title,book.author,"online",0,chapters.size,true,System.currentTimeMillis())
        val entry=Entry(book,chapters,meta)
        if (entries.size >= 12) entries.keys.firstOrNull { it != id && !isAdded(ctx,it) }?.let { entries.remove(it) }
        entries[id]=entry
        if(isAdded(ctx,id)) persist(ctx,entry)
        return entry
    }
    fun get(ctx: Context,id: String): Entry? = entries[id] ?: runCatching {
        val o=JSONObject(File(dir(ctx,id),"book.json").readText())
        val book=SourceBook(BookSource(o.getJSONObject("source")),o.getString("url"),o.getString("title"),o.optString("author"),o.optString("cover"),o.optString("intro"))
        val arr=o.getJSONArray("chapters")
        val chapters=(0 until arr.length()).map { val c=arr.getJSONObject(it); SourceChapter(c.getString("title"),c.getString("url")) }
        val meta=Books.listMeta(ctx).first { it.id==id }
        Entry(book,chapters,meta).also { entries[id]=it }
    }.getOrNull()
    @Synchronized private fun persist(ctx: Context, entry: Entry) {
        val b=entry.book
        val o=JSONObject().put("source",b.source.raw).put("url",b.url).put("title",b.title).put("author",b.author).put("cover",b.cover).put("intro",b.intro)
            .put("chapters",JSONArray(entry.chapters.map { JSONObject().put("title",it.title).put("url",it.url) }))
        val folder=dir(ctx,entry.meta.id).apply { mkdirs() }
        val temp=File(folder,"book.json.tmp"); temp.writeText(o.toString()); check(temp.renameTo(File(folder,"book.json"))) { "书籍索引保存失败" }
    }
    @Synchronized fun add(ctx: Context,entry: Entry) {
        persist(ctx,entry)
        Books.upsertMeta(ctx,entry.meta)
        entry.chapters.forEach { ch -> synchronized(texts) { texts[key(entry.meta.id,ch)] }?.let { writeChapter(ctx,entry.meta.id,ch,it) } }
    }
    private fun cachedFile(ctx: Context,id: String,ch: SourceChapter) = File(dir(ctx,id),digest(ch.url)+".txt")
    @Synchronized fun cached(ctx: Context,id: String,ci: Int): String? {
        val ch=get(ctx,id)?.chapters?.getOrNull(ci) ?: return null
        return synchronized(texts) { texts[key(id,ch)] } ?: cachedFile(ctx,id,ch).takeIf { it.exists() }?.readText()?.also { synchronized(texts) { texts[key(id,ch)]=it } }
    }
    @Synchronized private fun writeChapter(ctx: Context,id: String,ch: SourceChapter,text: String) {
        if(!isAdded(ctx,id)) return
        dir(ctx,id).mkdirs()
        val file=cachedFile(ctx,id,ch); val temp=File(file.path+".tmp"); temp.writeText(text)
        check(temp.renameTo(file)) { "章节缓存保存失败" }
    }
    fun load(ctx: Context,id: String,ci: Int, expectedGeneration: Long = generation(id), fetchContent: (BookSource,String) -> String = { source,url -> SourceEngine.content(source,url) }): String {
        check(epochs.matches(id,expectedGeneration)) { "缓存已清除，请重试" }
        cached(ctx,id,ci)?.let { return it }
        val entry=get(ctx,id) ?: error("书籍预览已结束，请重新打开")
        val ch=entry.chapters[ci]
        val text=fetchContent(entry.book.source,ch.url)
        synchronized(this) {
            check(epochs.matches(id,expectedGeneration)) { "缓存已清除，请重试" }
            synchronized(texts) { texts[key(id,ch)]=text }
            writeChapter(ctx,id,ch,text)
            errors.remove(key(id,ch))
        }
        return text
    }
    fun text(ctx: Context,id: String,ci: Int): String {
        cached(ctx,id,ci)?.let { return it }
        val ch=get(ctx,id)?.chapters?.getOrNull(ci) ?: return ""
        val k=key(id,ch)
        val epoch=generation(id); val pendingKey="$k@$epoch"
        errors[k]?.let { return "加载失败：$it\n\n请从目录重新选择本章重试。" }
        if(pending.add(pendingKey)) worker.execute {
            val error=runCatching { load(ctx.applicationContext,id,ci,epoch) }.exceptionOrNull()?.let { it.message ?: "网络连接失败" }
            if(error!=null && epochs.matches(id,epoch)) errors[k]=error
            pending.remove(pendingKey)
            main.post { if(epochs.matches(id,epoch)) listeners.values.toList().forEach { it(id,ci,error) } }
        }
        return "正在加载本章…"
    }
    fun retry(ctx: Context,id: String,ci: Int) { get(ctx,id)?.chapters?.getOrNull(ci)?.let { errors.remove(key(id,it)) } }
    fun downloaded(ctx: Context,id: String) = get(ctx,id)?.chapters?.count { cachedFile(ctx,id,it).exists() } ?: 0
    fun isCached(ctx: Context,id: String,ci: Int): Boolean {
        val ch=get(ctx,id)?.chapters?.getOrNull(ci) ?: return false
        return cachedFile(ctx,id,ch).isFile
    }
    @Synchronized fun downloadState(ctx: Context,id: String): DownloadCheckpoint = runCatching {
        val file=AtomicFile(File(dir(ctx,id),"download.json"))
        DownloadCheckpoint.fromJson(JSONObject(file.openRead().bufferedReader().use { it.readText() }))
    }.getOrDefault(DownloadCheckpoint())
    @Synchronized fun saveDownload(ctx: Context,id: String,epoch: Long,state: DownloadCheckpoint) {
        check(epochs.matches(id,epoch) && isAdded(ctx,id)) { "书籍或缓存已移除" }
        val file=AtomicFile(File(dir(ctx,id).apply { mkdirs() },"download.json"))
        val stream=file.startWrite()
        try { stream.write(state.toJson().toString().toByteArray(Charsets.UTF_8)); file.finishWrite(stream) }
        catch(e: Exception) { file.failWrite(stream); throw e }
    }
    @Synchronized fun clearCache(ctx: Context,id: String) {
        OnlineDownloads.cancel(id)
        epochs.invalidate(id)
        dir(ctx,id).listFiles()?.filter { it.extension=="txt" }?.forEach { it.delete() }
        AtomicFile(File(dir(ctx,id),"download.json")).delete()
        synchronized(texts) { texts.keys.removeAll { it.startsWith("$id/") } }
        errors.keys.removeAll { it.startsWith("$id/") }
    }
    @Synchronized fun remove(ctx: Context,id: String) {
        entries.remove(id); clearCache(ctx,id)
        File(dir(ctx,id),"book.json").delete(); dir(ctx,id).delete()
    }
}
