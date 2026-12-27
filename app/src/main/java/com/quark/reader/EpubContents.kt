package com.quark.reader

import org.jsoup.Jsoup
import org.jsoup.parser.Parser
import java.util.zip.ZipFile

/** EPUB 3 navigation and EPUB 2 NCX point to starts, not every file in the spine. */
internal object EpubContents {
    fun read(zip: ZipFile, manifest: Map<String, Triple<String,String,String>>, toc: String?,
             spine: Set<String>, resolve: (String,String) -> String): Map<String,String> {
        val nav = manifest.values.firstOrNull { "nav" in it.third.split(Regex("\\s+")) }
        val ncx = manifest[toc] ?: manifest.values.firstOrNull {
            it.second == "application/x-dtbncx+xml" || it.first.endsWith(".ncx",true)
        }
        for ((path,html) in listOfNotNull(nav?.first?.let { it to true }, ncx?.first?.let { it to false })) {
            val entry = zip.getEntry(path) ?: continue
            val doc = runCatching {
                zip.getInputStream(entry).use { Jsoup.parse(it,null,"",Parser.xmlParser()) }
            }.getOrNull() ?: continue
            val starts = linkedMapOf<String,String>()
            fun add(href: String, label: String) {
                val src = href.trim()
                val title = label.trim().replace(Regex("\\s+"), " ")
                if (src.isBlank() || title.isEmpty() || src.startsWith("//") || ':' in src.substringBefore('/')) return
                val key = if (src.startsWith("#")) path else resolve(path,src)
                if (key in spine && key !in starts) starts[key] = title
            }
            if (html) {
                val menus = doc.select("nav")
                val menu = menus.firstOrNull { "toc" in it.attr("epub:type").split(' ') || it.attr("role") == "doc-toc" }
                    ?: menus.singleOrNull()?.takeIf { it.attr("epub:type").isBlank() } ?: continue
                menu.select("a[href]").forEach { add(it.attr("href"),it.text()) }
            } else {
                for (point in doc.select("navMap navPoint")) {
                    val link = point.children().firstOrNull { it.tagName().substringAfter(':') == "content" } ?: continue
                    val label = point.children().firstOrNull { it.tagName().substringAfter(':') == "navLabel" } ?: continue
                    add(link.attr("src"),label.text())
                }
            }
            if (starts.isNotEmpty()) return starts
        }
        return emptyMap()
    }
}
