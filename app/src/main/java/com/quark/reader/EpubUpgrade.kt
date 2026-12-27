package com.quark.reader

import android.content.Context
import java.io.File

/** Only an unambiguous match may reuse a library ID. The new files already exist
 * under a fresh storageId; the preference commit switches index and anchors together. */
internal object EpubUpgrade {
    private fun significant(c: Char) = !c.isWhitespace() && c != '\uFFFC'
    private fun plain(s: String) = s.filter(::significant)

    private class Mapping(val old: Books.Handle, val fresh: Books.Handle, val indices: IntArray) {
        fun map(ci: Int, offset: Int): Pair<Int,Int> {
            val dest = indices.getOrNull(ci) ?: return ci to offset
            if (offset < 0) return dest to offset
            val a = old.chapterText(ci)
            val b = fresh.chapterText(dest)
            if (a == b) return dest to offset
            val start = b.indexOf(a)
            if (start >= 0) return dest to (start + offset).coerceAtMost(b.length)
            val mark = offset.coerceIn(0,a.length)
            if (a.getOrNull(mark) == '\uFFFC') {
                var nth = a.take(mark).count { it == '\uFFFC' }
                for (i in b.indices) if (b[i] == '\uFFFC' && nth-- == 0) return dest to i
            }
            // Map through the same sequence of visible characters, allowing
            // recovered headings and inserted image placeholders between words.
            var left = (plain(b).length - plain(a).length).coerceAtLeast(0) + a.take(mark).count(::significant)
            for (i in b.indices) if (significant(b[i]) && left-- == 0) return dest to i
            return dest to b.length
        }
    }

    private fun match(ctx: Context, old: Books.Handle, fresh: Books.Handle): Mapping? {
        if (old.chapters.isEmpty()) return null
        val indices = IntArray(old.chapters.size)
        val pictures = old.chapters.any { it.pictures.isNotEmpty() }
        var i = 0
        for ((j,chapter) in fresh.chapters.withIndex()) {
            val body = fresh.chapterText(j)
            if (!pictures && chapter.isGallery(body)) continue
            val previous = old.chapters.getOrNull(i) ?: return null
            val a = plain(old.chapterText(i))
            val b = plain(body)
            if (a != b && plain(previous.title) + a != b) return null
            if (pictures) {
                if (previous.pictures.size != chapter.pictures.size) return null
                previous.pictures.zip(chapter.pictures).forEach { (p,q) ->
                    val before = File(Books.illustrations(ctx,old.meta.storageId),"${p.number}.img")
                    val after = File(Books.illustrations(ctx,fresh.meta.storageId),"${q.number}.img")
                    if (before.isFile && (before.length() != after.length() || !sameBytes(before,after))) return null
                }
            }
            indices[i++] = j
        }
        return if (i == indices.size) Mapping(old,fresh,indices) else null
    }

    private fun sameBytes(a: File,b: File): Boolean = a.inputStream().use { first ->
        b.inputStream().use { second ->
            val x = ByteArray(32768)
            val y = ByteArray(32768)
            var equal = true
            while (true) {
                val n = first.read(x)
                if (n < 0) break
                if (second.read(y) != n || !x.contentEquals(y)) { equal = false; break }
            }
            equal
        }
    }

    fun publish(ctx: Context, meta: Books.Meta) {
        val fresh = Books.Handle(ctx,meta)
        val candidates = Books.listMeta(ctx).filter { it.kind == "epub" && (it.epubDigest == meta.epubDigest ||
            (it.epubDigest.isBlank() && it.title == meta.title && it.author == meta.author)) }
        val handles = mutableListOf<Books.Handle>()
        try {
            require(fresh.chapters.isNotEmpty())
            val exact = candidates.filter { it.epubDigest == meta.epubDigest }
            val matched = exact.ifEmpty { candidates }.mapNotNull { candidate ->
                val old = Books.Handle(ctx,candidate).also(handles::add)
                match(ctx,old,fresh)
            }.singleOrNull()
            synchronized(Books) {
                val list = Books.listMeta(ctx)
                val old = matched?.old?.meta
                val index = list.indexOfFirst { it.id == old?.id && it.storageId == old?.storageId }
                if (matched == null || old == null || index < 0) {
                    Books.upsertMeta(ctx,meta)
                    return
                }
                val prefs = Prefs.get(ctx)
                val progress = prefs.readProgress(old.id)
                val position = matched.map(progress?.optInt("ci") ?: old.lastCi, progress?.optInt("charOffset",-1) ?: old.lastCharOffset)
                meta.id = old.id
                meta.addedAt = old.addedAt
                meta.lastCi = position.first
                meta.lastCharOffset = position.second
                meta.lastRatio = list[index].lastRatio
                progress?.put("ci",position.first)?.put("charOffset",position.second)
                list[index] = meta
                prefs.replaceEpub(list,old.id,progress) { mark ->
                    val (chapter,offset) = matched.map(mark.chapter,mark.offset)
                    mark.copy(chapter=chapter,offset=offset,title=fresh.chapters.getOrNull(chapter)?.title ?: mark.title)
                }
                runCatching { Books.removeFiles(ctx,old.storageId) }
            }
        } finally {
            handles.forEach { it.close() }
            fresh.close()
        }
    }
}
