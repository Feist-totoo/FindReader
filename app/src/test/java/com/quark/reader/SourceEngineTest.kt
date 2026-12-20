package com.quark.reader

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class SourceEngineTest {
    private val base = "https://example.org"
    private fun source(vararg rules: Pair<String, String>) = SourceStore.normalize(JSONObject().apply {
        put("bookSourceName", "测试"); put("bookSourceUrl", base)
        rules.forEach { (k,v) -> put(k,v) }
    })
    private fun failure(part: String, action: () -> Unit) {
        try { action(); fail("Expected failure containing $part") }
        catch (e: IllegalArgumentException) { assertTrue(e.message.orEmpty(), e.message.orEmpty().contains(part)) }
    }

    @Test fun rootAttributesAreReadFromTheMatchedNode() {
        val node = "<a href='/chapter/1'>第一章<span>开端</span></a>"
        assertEquals("/chapter/1", SourceRules.value(node,"@href",base))
        assertEquals("/chapter/1", SourceRules.value(node,"href",base))
        assertEquals("第一章开端", SourceRules.value(node,"@text",base))
        assertTrue(SourceRules.value(node,"@html",base).contains("href"))
    }

    @Test fun cssSeparatorsRespectAttributeValues() {
        val html="<div data-user='a@b' lang='zh-CN'><a href='/ok'>标题</a></div>"
        assertEquals("标题", SourceRules.value(html,"div[data-user='a@b'][lang|=zh]@text",base))
        assertEquals("/ok", SourceRules.value(html,".missing@href|div@a@href",base))
        assertEquals("/ok", SourceRules.value(html,"a@attr(href)",base))
    }

    @Test fun regexCapturesAndJsonWildcardsWork() {
        assertEquals(listOf("甲","乙"), SourceRules.nodes("<b>甲</b><b>乙</b>","regex:<b>(.*?)</b>##1",base))
        val json="""{"items":[{"name":"甲"},{"name":"乙"},{"name":null}]}"""
        assertEquals(listOf("甲","乙"), SourceRules.nodes(json,"json:items[*].name",base))
        assertEquals("乙", SourceRules.value(json,"json:$.items[1].name",base))
        assertEquals("甲", SourceRules.value(json,"json:absent|json:items[0].name",base))
    }

    @Test fun emptyRulesHavePracticalHtmlDefaults() {
        val s=source()
        val html="""<article><h3><a href='/book/1'>小书</a></h3><span class='author'>作者</span><img data-src='/cover.jpg'></article>"""
        val result=SourceEngine.parseSearch(s,html)
        assertEquals(1,result.size)
        assertEquals("$base/book/1",result[0].url)
        assertEquals("$base/cover.jpg",result[0].cover)
        val detail=SourceEngine.parseDetail(result[0],"<h1>新标题</h1><div id='intro'>简介</div>")
        assertEquals("新标题",detail.title); assertEquals("作者",detail.author); assertEquals("简介",detail.intro)
        assertEquals(listOf(SourceChapter("第一章","$base/c1")), SourceEngine.parseChapters(detail,"<div id='list'><a href='/c1'>第一章</a><a href='/c1'>第一章</a></div>"))
    }

    @Test fun nativeAndLegadoSourcesNormalizeWithoutLosingRules() {
        val native=SourceStore.normalize(JSONObject("""{"name":"原生","baseUrl":"$base","htmlSearch":{"url":"/search?q={keyword}","listSelector":".item","titleSelector":"a@text","detailUrlSelector":"a@href","method":"POST","body":"q={keyword}"},"htmlChapters":{"listSelector":"#list a","nameSelector":"@text","hrefSelector":"@href"},"htmlContent":{"textSelector":"#content@html"}}"""))
        assertEquals("@href",native.rule("ruleChapterUrl")); assertEquals("POST",native.rule("searchMethod"))
        val legado=SourceStore.normalize(JSONObject("""{"bookSourceName":"嵌套","bookSourceUrl":"$base","searchUrl":"/s?q={{key}}","ruleSearch":{"bookList":".row","name":"h2@text","bookUrl":"a@href"},"ruleToc":{"chapterList":"#toc a","chapterUrl":"@href"},"ruleContent":{"content":"article@html","nextContentUrl":"a.next@href"}}"""))
        assertEquals(".row",legado.rule("ruleSearchList")); assertEquals("@href",legado.rule("ruleChapterUrl"))
        assertEquals("a.next@href",legado.rule("ruleContentUrlNext"))
    }

    @Test fun searchPostOptionsAndEncodingAreDeterministic() {
        val s=source("ruleSearchUrl" to """/search,{"method":"POST","body":"q={{key}}&p={{page}}","charset":"GBK","headers":{"X-Test":"yes"}}""", "searchPageOffset" to "-1")
        val request=SourceEngine.searchRequest(s,"中文 &",1)
        assertEquals("$base/search",request.url)
        assertEquals("POST",request.method)
        assertEquals("q=%D6%D0%CE%C4+%26&p=0",request.body)
        assertEquals("yes",request.source.raw.getJSONObject("headers").getString("X-Test"))
    }

    @Test fun jsonApiSearchTocAndParagraphsWorkTogether() {
        val s=source("ruleSearchList" to "json:items", "ruleSearchName" to "json:titleZh|json:titleJp", "ruleSearchNoteUrl" to "template:/api/novel/{providerId}/{novelId}",
            "ruleChapterList" to "json:toc", "ruleChapterName" to "json:titleZh", "ruleChapterUrl" to "template:{bookUrl}/chapter/{chapterId}",
            "ruleBookContent" to "json:sakuraParagraphs|json:youdaoParagraphs")
        val book=SourceEngine.parseSearch(s,"""{"items":[{"providerId":"hameln","novelId":"123","titleZh":"中文名"}]}""").single()
        assertEquals("$base/api/novel/hameln/123",book.url)
        val chapters=SourceEngine.parseChapters(book,"""{"toc":[{"titleZh":"卷一"},{"titleZh":"开始","chapterId":"1"}]}""")
        assertEquals(listOf(SourceChapter("开始","${book.url}/chapter/1")),chapters)
        assertEquals("甲\n\n乙 <3",SourceEngine.parseContent(s,"""{"sakuraParagraphs":[],"youdaoParagraphs":["甲","乙 <3"]}"""))
    }

    @Test fun htmlContentPreservesParagraphsAndRemovesScripts() {
        val text=SourceEngine.parseContent(source(),"<div id='content'><p>第一段<br>第二行</p><script>danger()</script><p>下一段</p><div class='ads'>广告</div></div>")
        assertTrue(text.contains("第一段\n第二行")); assertTrue(text.contains("下一段"))
        assertFalse(text.contains("danger")); assertFalse(text.contains("广告"))
    }

    @Test fun paginatedTocDeduplicatesAndRejectsCyclesBeforeRefetching() {
        val s=source("ruleChapterUrlNext" to "a.next@href")
        val book=SourceBook(s,"$base/book","书")
        val pages=mapOf(book.url to "<div id='list'><a href='/c1'>一</a></div><a class='next' href='/page2'>下页</a>",
            "$base/page2" to "<div id='list'><a href='/c1'>一</a><a href='/c2'>二</a></div>")
        assertEquals(2,SourceEngine.chapters(book) { pages.getValue(it) }.size)
        var calls=0
        failure("循环") { SourceEngine.chapters(book) { calls++; "<div id='list'><a href='/c'>一</a></div><a class='next' href='/book'>下页</a>" } }
        assertEquals(1,calls)
    }

    @Test fun contentPaginationRejectsCyclesAndConcatenatesPages() {
        val s=source("ruleContentUrlNext" to "a.next@href")
        val text=SourceEngine.content(s,"$base/1") { url -> if(url.endsWith("/1")) "<article>一</article><a class='next' href='/2'>下一页</a>" else "<article>二</article>" }
        assertEquals("一\n\n二",text)
        failure("循环") { SourceEngine.content(s,"$base/1") { "<article>一</article><a class='next' href='/1'>下一页</a>" } }
    }

    @Test fun unsafeSchemesAndExecutableRulesFailClearly() {
        failure("JavaScript") { SourceRules.value("", "@JS:alert(1)",base) }
        failure("HTTP") { SourceRules.absolute(base,"file:///private.txt") }
        failure("HTTP") { SourceRules.absolute(base,"https://") }
        failure("正文为空") { SourceEngine.parseContent(source(),"<h1>登录</h1>") }
    }
}
