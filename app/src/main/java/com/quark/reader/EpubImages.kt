package com.quark.reader

import android.graphics.BitmapFactory
import android.util.Base64
import org.jsoup.Jsoup
import org.jsoup.nodes.TextNode
import java.io.File
import java.util.zip.ZipFile

/** One U+FFFC per picture, in document order. No archive path becomes a file name. */
data class EpubPicture(val number: Int, val width: Int, val height: Int, val note: Boolean = false)

internal class EpubImages(
    private val zip: ZipFile,
    private val dir: File,
    private val resolve: (String, String) -> String
) {
    data class Section(val text: String, val heading: String?, val pictures: List<EpubPicture>, val pageTitle: String = "")
    private val saved = mutableMapOf<String, EpubPicture?>()
    private var serial = 0
    private var references = 0
    private val remote = Regex("""^(?:[a-z][a-z0-9+.-]*:|//)""", RegexOption.IGNORE_CASE)
    private val raster = Regex("""\.(png|jpe?g|gif|webp|bmp|avif)$""", RegexOption.IGNORE_CASE)

    private fun image(base: String, href: String, nested: Boolean = false): EpubPicture? {
        val src = href.trim()
        val inline = src.startsWith("data:image/", true)
        if (src.isEmpty() || src.startsWith('#') || (!inline && remote.containsMatchIn(src))) return null
        val path = if (inline) src else resolve(base, src)
        if (saved.containsKey(path)) return saved[path]
        require(saved.size < 20000) { "EPUB 图片资源过多" }
        val picture = runCatching {
            if (inline) {
                if (src.length > 16 * 1024 * 1024 || !src.substringBefore(',').endsWith(";base64", true)) return null
                save(Base64.decode(src.substringAfter(','), Base64.DEFAULT))
            } else {
                val entry = zip.getEntry(path) ?: return@runCatching null
                zip.getInputStream(entry).use { input ->
                    if (path.endsWith(".svg", true) && !nested) {
                        val link = Jsoup.parse(input, null, "").selectFirst("image") ?: return@use null
                        image(path, link.attr("xlink:href").ifEmpty { link.attr("href") }, true)
                    } else {
                        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                        BitmapFactory.decodeStream(input, null, bounds)
                        if (!valid(bounds)) return@use null
                        val key = ++serial
                        dir.mkdirs()
                        zip.getInputStream(entry).use { data ->
                            File(dir, "$key.img").outputStream().use { data.copyTo(it) }
                        }
                        EpubPicture(key, bounds.outWidth, bounds.outHeight)
                    }
                }
            }
        }.getOrNull()
        saved[path] = picture
        return picture
    }

    private fun valid(o: BitmapFactory.Options) = o.outWidth in 1..65535 && o.outHeight in 1..65535 &&
        o.outWidth.toLong() * o.outHeight <= 120_000_000L

    private fun save(bytes: ByteArray): EpubPicture? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        if (!valid(bounds)) return null
        val key = ++serial
        dir.mkdirs()
        File(dir, "$key.img").writeBytes(bytes)
        return EpubPicture(key, bounds.outWidth, bounds.outHeight)
    }

    fun read(path: String, mime: String): Section? {
        val entry = zip.getEntry(path) ?: return null
        if (raster.containsMatchIn(path) || mime.startsWith("image/") && !mime.contains("svg")) {
            val pic = image("", android.net.Uri.encode(path, "/")) ?: return null
            return Section("\uFFFC", null, listOf(pic))
        }
        if (!mime.contains("html") && !mime.contains("xml") &&
            !Regex("""\.(x?html?|svg)$""", RegexOption.IGNORE_CASE).containsMatchIn(path)) return null
        val document = zip.getInputStream(entry).use { Jsoup.parse(it, null, "") }
        document.select("script,style,noscript,nav,iframe,form,svg defs").remove()
        val body = document.body()
        // Strip literal object markers first so a book cannot shift another picture's position.
        body.getAllElements().forEach { el ->
            el.textNodes().forEach { if ('\uFFFC' in it.wholeText) it.text(it.wholeText.replace("\uFFFC", "")) }
        }
        val pictures = mutableListOf<EpubPicture>()
        for (el in body.select("img,image,object,embed")) {
            if (el.root() !== document) continue
            val pic = listOf("data-src", "data-original", "src", "xlink:href", "href", "data")
                .firstNotNullOfOrNull { key -> el.attr(key).takeIf(String::isNotBlank)?.let { image(path, it) } }
            if (pic == null && el.tagName() == "object") { el.unwrap(); continue }
            val target = el.closest("svg") ?: el
            if (pic != null) {
                require(++references <= 60000) { "EPUB 插图数量过多" }
                val note = el.closest("a[href^=#],a[role=doc-noteref],.duokan-footnote") != null &&
                    (el.closest(".duokan-footnote,a[role=doc-noteref]") != null ||
                        el.parents().any { it.attr("epub:type") == "noteref" })
                pictures.add(if (note) pic.copy(note = true) else pic)
                target.before(TextNode(if (note) "\uFFFC" else "\n\uFFFC\n"))
            } else {
                val alt = el.attr("alt").replace("\uFFFC", "")
                if (alt.isNotBlank()) target.before(TextNode(alt))
            }
            if (target === el) el.remove()
        }
        body.select("svg").remove()
        body.select("p,div,li,tr,figure,figcaption,blockquote,h1,h2,h3,h4,h5,h6").forEach { it.appendText("\n") }
        val text = body.wholeText().lineSequence().map { it.trim() }.filter { it.isNotEmpty() }.joinToString("\n")
        val heading = body.selectFirst("h1,h2,h3,h4,h5,h6")?.text()?.takeUnless { '\uFFFC' in it }
        return Section(text, heading, pictures, document.title().trim())
    }
}
