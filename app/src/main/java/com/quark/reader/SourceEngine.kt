package com.quark.reader

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import org.jsoup.Jsoup
import org.jsoup.HttpStatusException
import java.io.IOException
import java.net.URI
import java.net.URLEncoder
import java.nio.charset.Charset
import java.security.MessageDigest

data class BookSource(val raw: JSONObject) {
    val name get() = raw.optString("bookSourceName", raw.optString("name"))
    val url get() = raw.optString("bookSourceUrl", raw.optString("baseUrl"))
    val id get() = digest(url)
    val enabled get() = raw.optBoolean("enable", raw.optBoolean("enabled", true))
    val group get() = raw.optString("bookSourceGroup")
    fun rule(key: String) = raw.optString(key).trim()
}
fun digest(s: String): String = MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }.take(24)
data class SourceBook(val source: BookSource, val url: String, val title: String, val author: String = "", val cover: String = "", val intro: String = "")
data class SourceChapter(val title: String, val url: String)

/** Declarative rule subset. JavaScript is not executed. Java regex has no hard execution deadline;
 * source authors should prefer CSS/JSON and avoid ambiguous nested repetitions on large documents. */
object SourceRules {
    fun check(rule: String) {
        require(!Regex("(?i)@js\\s*:|<js>|javascript:").containsMatchIn(rule)) { "此规则包含 JavaScript，暂不支持执行" }
        require(rule.length <= 16384) { "规则过长" }
    }
    fun nodes(html: String, rule: String, base: String): List<String> {
        check(rule)
        if (rule.startsWith("regex:")) {
            val parts = rule.removePrefix("regex:").split("##", limit = 2)
            val group = if (parts.size == 1) 0 else parts[1].toIntOrNull() ?: error("正则捕获组必须为数字")
            require(group >= 0) { "正则捕获组必须大于等于 0" }
            return Regex(parts[0], RegexOption.DOT_MATCHES_ALL).findAll(html).take(10000).map {
                require(group < it.groupValues.size) { "正则捕获组 $group 不存在" }; it.groupValues[group]
            }.toList()
        }
        if (rule.startsWith("json:") || rule.startsWith("$.")) {
            for (alternative in splitOutside(rule, "|").filter { it.isNotBlank() }) {
                require(alternative.startsWith("json:") || alternative.startsWith("$.")) { "JSON 备用规则也必须以 json: 开头" }
                val found = jsonPath(html, alternative.removePrefix("json:")).flatMap { value ->
                    if (value is JSONArray) (0 until value.length()).mapNotNull { value.opt(it).takeUnless { v -> v == JSONObject.NULL }?.toString() }
                    else listOf(value.toString())
                }.filter { it.isNotBlank() }
                if (found.isNotEmpty()) return found
            }
            return emptyList()
        }
        val doc = Jsoup.parse(html, base)
        doc.outputSettings().prettyPrint(false)
        return splitOutside(rule, "&&").flatMap { part -> doc.select(css(part)).map { it.outerHtml() } }.distinct().take(10000)
    }
    private fun css(s: String): String = splitOutside(s, "@").joinToString(" ") { token ->
        val normalized = token.trim().replace(Regex("^id\\."), "#").replace(Regex("^class\\."), ".")
        // Jsoup does not implement CSS's dash-match operator. Translate it to its regex selector.
        Regex("\\[([\\w:-]+)\\|=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\]\\s]+))\\]").replace(normalized) { m ->
            val literal = m.groupValues.drop(2).firstOrNull { it.isNotEmpty() }.orEmpty()
            "[${m.groupValues[1]}~=^${Regex.escape(literal)}(?:-|$)]"
        }
    }
    /** Delimiters inside CSS attributes, quoted literals and pseudo-selectors are data. */
    private fun splitOutside(input: String, delimiter: String): List<String> {
        val out = mutableListOf<String>(); var start = 0; var depth = 0; var quote = '\u0000'; var i = 0
        while (i < input.length) {
            val c = input[i]
            if (c == '\\') { i += 2; continue }
            if (quote != '\u0000') { if (c == quote) quote = '\u0000' }
            else if (c == '\'' || c == '"') quote = c
            else if (c == '[' || c == '(') depth++
            else if (c == ']' || c == ')') depth--
            else if (depth == 0 && input.startsWith(delimiter, i)) {
                out.add(input.substring(start, i)); i += delimiter.length; start = i; continue
            }
            i++
        }
        out.add(input.substring(start)); return out
    }
    fun value(html: String, rule: String, base: String, variables: Map<String, String> = emptyMap()): String {
        check(rule)
        if (rule.isBlank()) return ""
        if (rule.startsWith("template:")) {
            val item = runCatching { JSONObject(html) }.getOrNull()
            var missing = false
            val result = Regex("\\{([A-Za-z0-9_.]+)\\}").replace(rule.removePrefix("template:")) { match ->
                val key = match.groupValues[1]
                val value = variables[key] ?: if (key == "bookUrl") base else item?.optString(key).orEmpty()
                if (value.isBlank()) missing = true
                if (key.endsWith("Url")) value else URLEncoder.encode(value, "UTF-8").replace("+", "%20")
            }
            return if (missing) "" else result
        }
        if (rule.startsWith("regex:") || rule.startsWith("json:") || rule.startsWith("$.")) return nodes(html, rule, base).firstOrNull().orEmpty()
        val alternatives = splitOutside(rule, "|").filter { it.isNotBlank() }
        for (r in alternatives) {
            val clean = r.substringBefore("@Header:").trim()
            val segments = splitOutside(clean, "@")
            val attr = if (segments.size > 1) segments.last() else if (clean in listOf("text", "html", "href", "src", "ownText")) clean else "text"
            val selector = if (segments.size > 1) segments.dropLast(1).joinToString("@") else if (clean == attr) "" else clean
            val doc = Jsoup.parse(html, base)
            doc.outputSettings().prettyPrint(false)
            val elements = if (selector.isBlank()) {
                if (attr in listOf("text", "html", "ownText")) listOf(doc.body())
                else listOfNotNull(doc.body().children().firstOrNull() ?: doc.head().children().firstOrNull())
            } else doc.select(css(selector))
            val result = elements.joinToString(if (attr == "text") "\n" else "") { el ->
                when (attr) { "text" -> el.wholeText(); "html" -> el.html(); "ownText" -> el.ownText(); else -> el.attr(attr.removePrefix("attr:").removePrefix("attr(").removeSuffix(")")) }
            }.trim()
            if (result.isNotEmpty()) return result
        }
        return ""
    }
    private fun jsonPath(input: String, path: String): List<Any> {
        var values: List<Any> = listOf(if (input.trim().startsWith("[")) JSONArray(input) else JSONObject(input))
        val normalized = path.removePrefix("$").trimStart('.').replace(Regex("\\[(\\d+|\\*)\\]"), ".$1")
            .replace(Regex("\\[['\"]([^'\"]+)['\"]\\]"), ".$1").trimStart('.')
        require(!normalized.contains('[') && !normalized.contains(']')) { "JSON 路径只支持字段、数组下标和 [*]" }
        normalized.split('.').filter { it.isNotBlank() }.forEach { key ->
            values = values.flatMap { v ->
                when {
                    key == "*" && v is JSONArray -> (0 until v.length()).map { v.opt(it) }
                    key == "*" && v is JSONObject -> v.keys().asSequence().map { v.opt(it) }.toList()
                    v is JSONObject -> listOf(v.opt(key))
                    v is JSONArray -> listOf(v.opt(key.toIntOrNull() ?: -1))
                    else -> emptyList()
                }.filterNotNull().filter { it != JSONObject.NULL }
            }
        }
        return values
    }
    fun absolute(base: String, url: String): String {
        if (url.isBlank()) return ""
        val u = try { URI(base).resolve(url.trim().replace(" ", "%20")).normalize().toString() }
            catch (e: java.net.URISyntaxException) { throw IllegalArgumentException("只支持有效的 HTTP / HTTPS 地址", e) }
            catch (e: IllegalArgumentException) { throw IllegalArgumentException("只支持有效的 HTTP / HTTPS 地址", e) }
        val uri = URI(u)
        require(uri.scheme?.lowercase() in listOf("https", "http") && !uri.host.isNullOrBlank() && uri.userInfo == null) { "只支持有效的 HTTP / HTTPS 地址" }
        return u
    }
}

object SourceStore {
    fun load(ctx: Context): List<BookSource> = parseArray(ctx.getSharedPreferences("sources", 0).getString("items", "[]")!!).map { BookSource(it) }
    @Synchronized fun save(ctx: Context, sources: List<BookSource>) {
        ctx.getSharedPreferences("sources", 0).edit().putString("items", JSONArray(sources.map { it.raw }).toString()).apply()
    }
    fun parseArray(text: String): List<JSONObject> {
        require(text.length <= 2 * 1024 * 1024) { "书源文件超过 2 MB" }
        val str = text.trim().removePrefix("\uFEFF")
        val arr = if (str.startsWith("[")) JSONArray(str) else JSONObject(str).let { it.optJSONArray("sources") ?: JSONArray().put(it) }
        require(arr.length() <= 500) { "一次最多导入 500 个书源" }
        return (0 until arr.length()).map { arr.getJSONObject(it) }
    }
    fun normalize(input: JSONObject): BookSource {
        val o = JSONObject(input.toString())
        fun copy(dst: String, obj: JSONObject?, key: String) { if (o.optString(dst).isBlank() && obj?.optString(key)?.isNotBlank() == true) o.put(dst, obj.optString(key)) }
        copy("bookSourceName", o, "name"); copy("bookSourceUrl", o, "baseUrl"); copy("ruleSearchUrl", o, "searchUrl")
        val search = o.optJSONObject("ruleSearch")
        mapOf("bookList" to "List", "name" to "Name", "author" to "Author", "coverUrl" to "CoverUrl", "bookUrl" to "NoteUrl").forEach { (k,v) -> copy("ruleSearch$v", search, k) }
        val info = o.optJSONObject("ruleBookInfo")
        mapOf("name" to "ruleBookName", "author" to "ruleBookAuthor", "intro" to "ruleIntroduce", "coverUrl" to "ruleCoverUrl", "tocUrl" to "ruleTocUrl").forEach { (k,v) -> copy(v, info, k) }
        val toc = o.optJSONObject("ruleToc")
        mapOf("chapterList" to "List", "chapterName" to "Name", "chapterUrl" to "Url", "nextTocUrl" to "UrlNext").forEach { (k,v) -> copy("ruleChapter$v", toc, k) }
        copy("ruleBookContent", o.optJSONObject("ruleContent"), "content"); copy("ruleContentUrlNext", o.optJSONObject("ruleContent"), "nextContentUrl")
        val hs = o.optJSONObject("htmlSearch")
        mapOf("url" to "Url", "listSelector" to "List", "titleSelector" to "Name", "authorSelector" to "Author", "coverSelector" to "CoverUrl", "detailUrlSelector" to "NoteUrl").forEach { (k,v) -> copy("ruleSearch$v", hs, k) }
        copy("searchMethod", hs, "method"); copy("searchBody", hs, "body"); copy("charset", hs, "charset")
        val hc = o.optJSONObject("htmlChapters")
        copy("ruleChapterList", hc, "listSelector"); copy("ruleChapterName", hc, "nameSelector"); copy("ruleChapterUrl", hc, "hrefSelector"); copy("ruleTocUrl", hc, "tocUrlSelector")
        copy("ruleBookContent", o.optJSONObject("htmlContent"), "textSelector")
        copy("ruleChapterUrlNext", hc, "nextPageSelector")
        copy("ruleContentUrlNext", o.optJSONObject("htmlContent"), "nextPageSelector")
        if (!o.has("headers") && hs?.optJSONObject("headers") != null) o.put("headers", hs.getJSONObject("headers"))
        if (o.has("enabled") && !o.has("enable")) o.put("enable", o.optBoolean("enabled"))
        val source = BookSource(o)
        require(source.name.isNotBlank()) { "缺少书源名称" }
        SourceRules.absolute(source.url, source.url)
        o.keys().forEach { k -> if (k.startsWith("rule") && o.opt(k) is String) SourceRules.check(o.optString(k)) }
        return source
    }
    @Synchronized fun importJson(ctx: Context, text: String): String {
        val errors = mutableListOf<String>(); val accepted = mutableListOf<BookSource>()
        parseArray(text).forEach { raw -> runCatching { normalize(raw) }.onSuccess { accepted.add(it) }.onFailure { errors.add("${raw.optString("bookSourceName", raw.optString("name"))}: ${it.message}") } }
        save(ctx, (load(ctx) + accepted).associateBy { it.id }.values.toList())
        return "导入 ${accepted.size} 个书源" + if (errors.isEmpty()) "" else "\n" + errors.joinToString("\n")
    }
}

object SourceEngine {
    private const val MAX_RESPONSE_BYTES = 4 * 1024 * 1024
    fun fetch(source: BookSource, url: String, method: String = "GET", body: String = ""): String {
        if (Thread.currentThread().isInterrupted) throw InterruptedException()
        SourceRules.absolute(url, url)
        val delay = source.rule("bookDelayTime").toLongOrNull()?.coerceIn(0, 10000) ?: 0
        if (delay > 0) Thread.sleep(delay)
        require(method.isBlank() || method.uppercase() in listOf("POST", "GET")) { "只支持 GET / POST 请求" }
        val charset = source.rule("charset")
        if (charset.isNotBlank()) require(Charset.isSupported(charset)) { "不支持的字符编码：$charset" }
        val conn = Jsoup.connect(url).userAgent(source.rule("httpUserAgent").ifBlank { "Mozilla/5.0 FindReader/1.1" })
            .timeout(20000).maxBodySize(MAX_RESPONSE_BYTES + 1).ignoreContentType(true)
            .header("Referer", source.url).method(if (method.equals("POST", true)) org.jsoup.Connection.Method.POST else org.jsoup.Connection.Method.GET)
        conn.postDataCharset(charset.ifBlank { "UTF-8" })
        if (body.isNotBlank()) conn.requestBody(body).header("Content-Type", "application/x-www-form-urlencoded; charset=${charset.ifBlank { "UTF-8" }}")
        source.raw.optJSONObject("headers")?.let { headers -> headers.keys().forEach { key -> conn.header(key, headers.getString(key)) } }
        val response = try { conn.execute() } catch (e: HttpStatusException) {
            throw IOException("${source.name} 请求失败：HTTP ${e.statusCode} (${URI(url).host})", e)
        } catch (e: java.net.SocketTimeoutException) { throw IOException("${source.name} 请求超时，请稍后重试", e) }
        // Jsoup silently truncates maxBodySize; reserve one byte to distinguish truncation.
        val bytes = response.bodyAsBytes()
        require(bytes.size <= MAX_RESPONSE_BYTES) { "网页超过 4 MB，已停止解析" }
        if (charset.isNotBlank()) response.charset(charset)
        else if (!response.header("Content-Type").orEmpty().contains("charset=", true)) {
            val head = String(bytes, 0, minOf(bytes.size,8192), Charsets.ISO_8859_1)
            val declared = Regex("(?i)<meta[^>]*charset\\s*=\\s*['\"]?([a-zA-Z0-9_-]+)").find(head)?.groupValues?.get(1)
            if (declared != null && Charset.isSupported(declared)) response.charset(declared)
        }
        val text = response.body()
        require(!text.contains("cf-chl-") && !text.contains("Just a moment...")) { "网站需要浏览器验证，请在网站完成访问" }
        return text
    }
    private fun rule(s: BookSource, key: String, fallback: String) = s.rule(key).ifBlank { fallback }
    private fun value(s: BookSource, key: String, fallback: String, html: String, url: String) = SourceRules.value(html, rule(s, key, fallback), url)
    data class SearchRequest(val source: BookSource, val url: String, val method: String, val body: String)
    fun searchRequest(source: BookSource, keyword: String, page: Int = 1): SearchRequest {
        require(page >= 1) { "搜索页码从 1 开始" }
        val target = source.rule("ruleSearchUrl")
        require(target.isNotBlank()) { "书源未配置搜索地址，可在书源设置编辑" }
        SourceRules.check(target)
        val optionStart = Regex(",\\s*\\{").find(target)?.range?.first
        val options = optionStart?.let { JSONObject(target.substring(it + 1).trim()) }
        val requestSource = if (options == null) source else BookSource(JSONObject(source.raw.toString()).apply {
            if (options.has("charset")) put("charset", options.getString("charset"))
            options.optJSONObject("headers")?.let { extra ->
                val merged = optJSONObject("headers") ?: JSONObject()
                extra.keys().forEach { merged.put(it, extra.get(it)) }; put("headers", merged)
            }
        })
        val encoded = URLEncoder.encode(keyword, requestSource.rule("charset").ifBlank { "UTF-8" })
        val remotePage = page + source.raw.optInt("searchPageOffset", 0)
        fun template(t: String) = t.replace("{{key}}", encoded).replace("{keyword}", encoded).replace("searchKey", encoded).replace("{{page}}", "$remotePage").replace("{page}", "$remotePage").replace("searchPage", "$remotePage")
        return SearchRequest(requestSource, SourceRules.absolute(source.url, template(optionStart?.let { target.substring(0, it) } ?: target)),
            options?.optString("method")?.ifBlank { null } ?: source.rule("searchMethod").ifBlank { "GET" },
            template(options?.optString("body")?.ifBlank { null } ?: source.rule("searchBody")))
    }
    fun search(source: BookSource, keyword: String, page: Int = 1): List<SourceBook> {
        val request = searchRequest(source, keyword, page)
        return parseSearch(source, fetch(request.source, request.url, request.method, request.body), request.url)
    }
    fun parseSearch(source: BookSource, html: String, url: String = source.url): List<SourceBook> {
        return SourceRules.nodes(html, rule(source, "ruleSearchList", "article, .bookbox, .book, .novel-item, .search-result, .book-item, .search-list li"), url).mapNotNull { node ->
            val link = value(source, "ruleSearchNoteUrl", "a@href", node, url)
            val title = value(source, "ruleSearchName", "h3@text|h2@text|a@text", node, url)
            if (link.isBlank() || title.isBlank()) null else SourceBook(source, SourceRules.absolute(url, link), title,
                value(source, "ruleSearchAuthor", ".author@text", node, url),
                SourceRules.absolute(url, value(source, "ruleSearchCoverUrl", "img@data-src|img@src", node, url)))
        }.distinctBy { it.url }
    }
    fun detail(book: SourceBook): SourceBook {
        return parseDetail(book, fetch(book.source, book.url))
    }
    fun parseDetail(book: SourceBook, html: String): SourceBook {
        val s = book.source
        return book.copy(title = value(s,"ruleBookName","h1@text",html,book.url).ifBlank { book.title },
            author = value(s,"ruleBookAuthor",".author@text|meta[property=og:novel:author]@content",html,book.url).ifBlank { book.author },
            intro = value(s,"ruleIntroduce",".description@text|#intro@text|meta[name=description]@content",html,book.url),
            cover = SourceRules.absolute(book.url,value(s,"ruleCoverUrl","meta[property=og:image]@content",html,book.url)).ifBlank { book.cover })
    }
    fun parseChapters(book: SourceBook, html: String, url: String = book.url): List<SourceChapter> {
        val s = book.source
        return SourceRules.nodes(html,rule(s,"ruleChapterList","#list a, #chapters a, .chapter-list a, .chapters a, #chapterList a"),url).mapNotNull { node ->
            val link = SourceRules.value(node, rule(s,"ruleChapterUrl","a@href|@href"), url, mapOf("bookUrl" to book.url))
            val title=value(s,"ruleChapterName","text",node,url)
            if(link.isBlank() || title.isBlank()) null else SourceChapter(title,SourceRules.absolute(url,link))
        }.distinctBy { it.url }
    }
    fun chapters(book: SourceBook, fetchPage: (String) -> String = { fetch(book.source, it) }): List<SourceChapter> {
        val s = book.source; val out = linkedMapOf<String,SourceChapter>(); val seen = mutableSetOf<String>()
        var url = book.url; var html = fetchPage(url)
        val toc = value(s,"ruleTocUrl","",html,url)
        if(toc.isNotBlank()) { val next = SourceRules.absolute(url,toc); if(next != url) { url=next; html=fetchPage(url) } }
        repeat(100) {
            require(seen.add(url)) { "目录分页出现循环，请检查分页规则" }
            parseChapters(book, html, url).forEach { out[it.url] = it }
            require(out.size <= 100000) { "目录超过 100000 章，请检查规则" }
            val next=value(s,"ruleChapterUrlNext","",html,url)
            if(next.isBlank()) return out.values.toList().also { require(it.isNotEmpty()) { "未找到章节，请检查目录规则" } }
            url=SourceRules.absolute(url,next)
            require(url !in seen) { "目录分页出现循环，请检查分页规则" }
            html=fetchPage(url)
        }
        error("目录分页超过 100 页，请检查分页规则")
    }
    fun parseContent(source: BookSource, html: String, url: String = source.url): String {
        val selectedRule=rule(source,"ruleBookContent","#content@html|#chaptercontent@html|.chapter-content@html|.novel-content@html|article@html")
        val raw = if (selectedRule.startsWith("json:") || selectedRule.startsWith("$.")) SourceRules.nodes(html,selectedRule,url).joinToString("\n\n")
            else SourceRules.value(html,selectedRule,url)
        val text = if (selectedRule.startsWith("json:") || selectedRule.startsWith("$.") || selectedRule.endsWith("@text")) raw.trim()
        else {
            val doc=Jsoup.parse(raw.replace(Regex("(?i)<br\\s*/?>"),"\n").replace(Regex("(?i)</p>"),"\n\n"))
            doc.select("script, style, nav, .ads, .advertisement").remove()
            doc.wholeText().trim()
        }
        require(text.isNotBlank()) { "正文为空，可能需要登录或调整正文规则" }
        return text
    }
    fun content(source: BookSource, target: String, fetchPage: (String) -> String = { fetch(source, it) }): String {
        var url=target; val seen=mutableSetOf<String>(); val parts=mutableListOf<String>()
        repeat(30) {
            require(seen.add(url)) { "正文分页出现循环，请检查分页规则" }
            var html=fetchPage(url)
            val contentUrl=value(source,"ruleContentUrl","",html,url)
            if(contentUrl.isNotBlank()) {
                val linked=SourceRules.absolute(url,contentUrl)
                if(linked != url) {
                    require(seen.add(linked)) { "正文地址出现循环，请检查规则" }
                    url=linked; html=fetchPage(url)
                }
            }
            val text=parseContent(source,html,url)
            parts.add(text)
            require(parts.sumOf { it.length } <= 8 * 1024 * 1024) { "章节正文累计超过 8 MB" }
            val next=value(source,"ruleContentUrlNext","",html,url)
            if(next.isBlank()) return parts.joinToString("\n\n")
            url=SourceRules.absolute(url,next)
        }
        error("正文分页超过 30 页")
    }
}
