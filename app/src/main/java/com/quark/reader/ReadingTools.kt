package com.quark.reader

import org.json.JSONArray
import org.json.JSONObject
import java.text.Normalizer
import java.util.Locale
import java.util.UUID
import kotlin.math.abs

data class ReaderBookmark(
    val id: String = UUID.randomUUID().toString(),
    val chapter: Int, val url: String = "", val offset: Int,
    val title: String, val quote: String, val note: String = "",
    val created: Long = System.currentTimeMillis()
) {
    fun toJson() = JSONObject().put("id", id).put("chapter", chapter).put("url", url)
        .put("offset", offset).put("title", title).put("quote", quote).put("note", note).put("created", created)
    companion object {
        fun fromJson(o: JSONObject) = ReaderBookmark(o.getString("id"), o.optInt("chapter"), o.optString("url"),
            o.optInt("offset").coerceAtLeast(0), o.optString("title"), o.optString("quote"), o.optString("note"), o.optLong("created"))
    }
}

object ReadingTools {
    fun excerptRange(text: String, offset: Int): IntRange {
        if(text.isEmpty()) return IntRange.EMPTY
        var at=offset.coerceIn(0,text.lastIndex)
        while(at<text.lastIndex && text[at]=='\n') at++
        while(at>0 && text[at]=='\n') at--
        val paragraphStart=text.lastIndexOf('\n',at-1)+1
        val start=maxOf(paragraphStart,at-300)
        val end=text.indexOf('\n',at).let { if(it<0) text.length else it }.coerceAtMost(start+2000)
        return start until end
    }
    fun catalogue(titles: List<String>, query: String, reversed: Boolean): List<Int> {
        val key = Normalizer.normalize(query.trim(), Normalizer.Form.NFKC).lowercase(Locale.ROOT)
        val numeric = key.isNotEmpty() && key.all { it in '0'..'9' }
        val ordinal = key.toIntOrNull()
        val rows = titles.indices.filter { key.isEmpty() || if (numeric) it + 1 == ordinal || titles[it].trim() == key else
            Normalizer.normalize(titles[it], Normalizer.Form.NFKC).lowercase(Locale.ROOT).contains(key) }
        return if (reversed) rows.reversed() else rows
    }
    fun locate(text: String, mark: ReaderBookmark): Pair<Int, Boolean> {
        val fallback = mark.offset.coerceIn(0, (text.length - 1).coerceAtLeast(0))
        if (mark.quote.isEmpty()) return fallback to false
        var best = -1; var from = 0
        while (from < text.length) {
            val hit = text.indexOf(mark.quote, from)
            if (hit < 0) break
            if (best < 0 || abs(hit - mark.offset) < abs(best - mark.offset)) best = hit
            from = hit + mark.quote.length
        }
        return if (best < 0) fallback to false else best to true
    }
}

/** Persist URLs, not chapter indexes: reordered/refreshed catalogues remain resumable. */
data class DownloadCheckpoint(
    val state: String = "paused", val completed: Set<String> = emptySet(),
    val nextUrl: String = "", val message: String = ""
) {
    fun toJson() = JSONObject().put("version",1).put("state",state).put("completed",JSONArray(completed.toList()))
        .put("nextUrl",nextUrl).put("message",message)
    fun remaining(urls: List<String>) = urls.distinct().filterNot { it in completed }
    fun advance(url: String, urls: List<String>): DownloadCheckpoint {
        val done = completed + url
        val next = urls.firstOrNull { it !in done }.orEmpty()
        return copy(state = if (next.isEmpty()) "done" else "running", completed = done, nextUrl = next, message = "")
    }
    companion object {
        fun fromJson(o: JSONObject): DownloadCheckpoint {
            val a = o.optJSONArray("completed") ?: JSONArray()
            return DownloadCheckpoint(o.optString("state", "paused"), (0 until a.length()).map { a.getString(it) }.toSet(), o.optString("nextUrl"), o.optString("message"))
        }
    }
}

class CacheGenerations {
    private val generations = HashMap<String, Long>()
    @Synchronized fun current(id: String) = generations[id] ?: 0L
    @Synchronized fun invalidate(id: String) { generations[id] = current(id) + 1 }
    @Synchronized fun matches(id: String, generation: Long) = current(id) == generation
}
