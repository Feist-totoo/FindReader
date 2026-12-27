package com.quark.reader

import android.content.Context
import android.content.Intent
import android.graphics.Rect
import android.os.Bundle
import android.os.SystemClock
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Before
import org.junit.After
import org.junit.Test
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.EditText
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import org.json.JSONObject
import java.io.File
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Real Android storage, activities, dialogs and original reader views. No user data reset. */
@Suppress("DEPRECATION")
class ReadingUpgradeDeviceTest {
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val ctx: Context get()=instrumentation.targetContext
    private val ids=mutableListOf<String>()
    private var reader: ReaderActivity?=null
    private lateinit var original: Map<String, *>
    private val layoutKeys=listOf("fontIdx","lineSp","paraSp","marginXdpi","theme","night","pageMode","bookFont","tapSidePage")
    @Before fun setUp() {
        original=ctx.getSharedPreferences("settings",0).all.filterKeys { it in layoutKeys }
        Prefs.get(ctx).apply { fontIdx=5; pageMode="scroll"; night=false; theme="day"; tapSidePage=false }
    }
    @After fun tearDown() {
        reader?.let { instrumentation.runOnMainSync { it.finish() } }; instrumentation.waitForIdleSync()
        for(id in ids) { OnlineDownloads.cancel(id); until { !OnlineDownloads.running(id) }; Books.removeMeta(ctx,id) }
        val editor=ctx.getSharedPreferences("settings",0).edit()
        layoutKeys.forEach { editor.remove(it) }
        original.forEach { (k,v) -> when(v) { is String -> editor.putString(k,v); is Int -> editor.putInt(k,v); is Float -> editor.putFloat(k,v); is Boolean -> editor.putBoolean(k,v) } }
        editor.commit()
    }
    private fun until(timeout: Long=8000, condition: () -> Boolean) {
        val end=SystemClock.uptimeMillis()+timeout
        while(!condition()) { if(SystemClock.uptimeMillis()>end) fail("Timed out"); Thread.sleep(40) }
    }
    private fun online(badLast: Boolean=false): OnlineBooks.Entry {
        val source=BookSource(JSONObject().put("bookSourceName","设备回归").put("bookSourceUrl","https://example.org"))
        val book=SourceBook(source,"https://example.org/test/"+UUID.randomUUID(),"设备回归书籍","测试作者")
        val entry=OnlineBooks.prepare(ctx,book,listOf(SourceChapter("第一章","https://example.org/one"),SourceChapter("第二章",if(badLast) "file:///invalid-chapter" else "https://example.org/two")))
        ids.add(entry.meta.id); OnlineBooks.add(ctx,entry); return entry
    }
    @Test fun largeTxtImportAndSeekToEnd() {
        val temp = File.createTempFile("large-txt", ".txt", ctx.cacheDir)
        try {
            val chunk = "山海之间".repeat(4096).toByteArray()
            temp.outputStream().buffered().use { stream ->
                stream.write("书名：大文件测试\n第一章 千里\n".toByteArray())
                repeat(2048) { stream.write(chunk) }
                stream.write("尾页终点".toByteArray())
            }
            val done = CountDownLatch(1)
            val meta = Books.importTxt(ctx, android.net.Uri.fromFile(temp), temp.name, object : Books.ImportCallback {
                override fun onHeadReady(id: String) {}
                override fun onDone(id: String, ok: Boolean) { done.countDown() }
            })
            ids.add(meta.id)
            assertTrue(done.await(150, TimeUnit.SECONDS))
            assertTrue(meta.parsed)
            assertEquals("大文件测试", meta.title)
            val handle = Books.open(ctx, meta.id)!!
            try {
                assertTrue(handle.chapters.size > 1000)
                assertTrue(handle.chapterText(handle.chapters.lastIndex).endsWith("尾页终点"))
                assertEquals(2048L * chunk.size + "尾页终点".toByteArray().size, handle.totalChars)
            } finally { handle.close() }
        } finally { temp.delete() }
    }
    private fun local(count: Int=6): Books.Meta {
        val text=(1..count).joinToString("\n") { ci -> "第${ci}章 山间来信\n"+(1..35).joinToString("\n") { p -> "第${ci}封信第${p}段，山风穿过松林，将远方的消息送到窗前。我们沿着石径走向清晨。" } }
        val file = File.createTempFile("reader-test-", ".txt",ctx.cacheDir)
        try {
            file.writeText(text)
            val done = CountDownLatch(1)
            val meta = Books.importTxt(ctx, android.net.Uri.fromFile(file),"回归测试.txt",object:Books.ImportCallback {
                override fun onHeadReady(id:String) {}
                override fun onDone(id:String,ok:Boolean) { done.countDown() }
            })
            ids.add(meta.id)
            assertTrue(done.await(30,TimeUnit.SECONDS))
            assertTrue(meta.parsed)
            return meta
        } finally { file.delete() }
    }
    private fun launch(meta: Books.Meta): ReaderActivity {
        val a=instrumentation.startActivitySync(Intent(ctx,ReaderActivity::class.java).putExtra(ReaderActivity.EXTRA_BOOK_ID,meta.id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as ReaderActivity
        reader=a; instrumentation.waitForIdleSync(); Thread.sleep(300); return a
    }
    private fun tap(x: Float,y: Float) {
        val now=SystemClock.uptimeMillis()
        instrumentation.sendPointerSync(MotionEvent.obtain(now,now,MotionEvent.ACTION_DOWN,x,y,0))
        instrumentation.sendPointerSync(MotionEvent.obtain(now,now+80,MotionEvent.ACTION_UP,x,y,0))
        instrumentation.waitForIdleSync(); Thread.sleep(250)
    }
    private fun click(view: View) {
        val r=Rect(); instrumentation.runOnMainSync { assertTrue("View hidden: ${view.id}",view.getGlobalVisibleRect(r)) }
        tap(r.exactCenterX(),r.exactCenterY())
    }
    private fun click(id: Int)=click(reader!!.findViewById<View>(id))
    private fun menu() {
        if(!reader!!.findViewById<View>(R.id.topBar).isShown) {
            val r=Rect(); instrumentation.runOnMainSync { reader!!.findViewById<View>(R.id.viewport).getGlobalVisibleRect(r) }
            tap(r.centerX().toFloat(),r.top+180f)
        }
    }
    private fun node(text: String): AccessibilityNodeInfo? = instrumentation.uiAutomation.rootInActiveWindow?.findAccessibilityNodeInfosByText(text)?.firstOrNull { it.text?.toString()==text || it.contentDescription?.toString()==text }
    private fun clickText(text: String) {
        until { node(text)!=null }
        val r=Rect(); node(text)!!.getBoundsInScreen(r); tap(r.exactCenterX(),r.exactCenterY())
    }
    private fun screen(name: String) {
        val folder=File(ctx.getExternalFilesDir(null),"upgrade-validation").apply { mkdirs() }
        File(folder,"$name.png").outputStream().use { output -> instrumentation.uiAutomation.takeScreenshot().compress(android.graphics.Bitmap.CompressFormat.PNG,100,output) }
    }
    @Test fun testIndependentLayoutAndGlobalInteractionsSurviveReopen() {
        val first=local(); val second=local(); val global=Prefs.get(ctx)
        val scoped=Prefs.forBook(ctx,first.id)
        assertEquals(5,scoped.fontIdx)
        scoped.bookStyleEnabled=true; scoped.fontIdx=9; scoped.pageMode="rtl"; scoped.theme="dune"; scoped.tapSidePage=true
        assertEquals(5,global.fontIdx); assertTrue(global.tapSidePage)
        assertEquals(5,Prefs.forBook(ctx,second.id).fontIdx)
        assertEquals("rtl",Prefs.forBook(ctx,first.id).pageMode)
        scoped.bookStyleEnabled=false; assertEquals("scroll",scoped.pageMode)
        scoped.bookStyleEnabled=true; assertEquals(9,scoped.fontIdx); assertEquals("dune",scoped.theme)
        Books.removeMeta(ctx,first.id); assertFalse(Prefs.forBook(ctx,first.id).bookStyleEnabled)
    }
    @Test fun testBookmarksAndTypographySurviveBodyCacheClear() {
        val e=online(); val id=e.meta.id
        OnlineBooks.load(ctx,id,0) { _,_ -> "晨光照进窗前，松林在风里轻轻摇晃。" }
        val mark=ReaderBookmark(chapter=0,url=e.chapters[0].url,offset=0,title="一",quote="晨光",note="想法")
        Prefs.get(ctx).saveBookmark(id,mark); Prefs.get(ctx).writeProgress(id,0,0,.4f,8)
        Prefs.forBook(ctx,id).apply { bookStyleEnabled=true; fontIdx=8 }
        OnlineBooks.clearCache(ctx,id)
        assertNull(OnlineBooks.cached(ctx,id,0)); assertEquals(mark,Prefs.forBook(ctx,id).bookmarks(id).single())
        assertEquals(8,Prefs.forBook(ctx,id).fontIdx); assertEquals(8,Prefs.get(ctx).readProgress(id)!!.getInt("charOffset"))
        Prefs.get(ctx).saveBookmark(id,mark.copy(note="修改")); assertEquals(1,Prefs.get(ctx).bookmarks(id).size)
        Prefs.get(ctx).removeBookmark(id,mark.id); assertTrue(Prefs.get(ctx).bookmarks(id).isEmpty())
    }
    @Test fun testLateFetchIsRejectedAfterClearAndAfterRemoveReadd() {
        val e=online(); val pool=Executors.newSingleThreadExecutor()
        try {
            for(remove in listOf(false,true)) {
                val entered=CountDownLatch(1); val release=CountDownLatch(1)
                val result=pool.submit<Boolean> { runCatching { OnlineBooks.load(ctx,e.meta.id,0) { _,_ -> entered.countDown(); check(release.await(5,TimeUnit.SECONDS)); "迟到正文" } }.isFailure }
                assertTrue(entered.await(5,TimeUnit.SECONDS))
                if(remove) { Books.removeMeta(ctx,e.meta.id); OnlineBooks.add(ctx,e) } else OnlineBooks.clearCache(ctx,e.meta.id)
                release.countDown(); assertTrue(result.get(5,TimeUnit.SECONDS))
                assertNull(OnlineBooks.cached(ctx,e.meta.id,0)); assertEquals(0,OnlineBooks.downloaded(ctx,e.meta.id))
            }
        } finally { pool.shutdownNow() }
    }
    @Test fun testDownloadFailureCheckpointRetriesOnlyUnfinishedChapter() {
        val e=online(true); val id=e.meta.id
        OnlineBooks.load(ctx,id,0) { _,_ -> "已完成的第一章" }
        assertTrue(OnlineDownloads.start(ctx,id)); assertFalse(OnlineDownloads.start(ctx,id))
        until { !OnlineDownloads.running(id) }
        val failed=OnlineBooks.downloadState(ctx,id)
        assertEquals("error",failed.state); assertEquals(e.chapters[1].url,failed.nextUrl); assertEquals(1,failed.completed.size)
        OnlineBooks.load(ctx,id,1) { _,_ -> "修复后第二章" }
        assertTrue(OnlineDownloads.start(ctx,id)); until { !OnlineDownloads.running(id) }
        assertEquals("done",OnlineDownloads.state(ctx,id).state); assertEquals(2,OnlineBooks.downloaded(ctx,id))
    }
    @Test fun testDownloadPauseAndOrphanRunningStateResume() {
        val e=online(); val id=e.meta.id
        e.chapters.indices.forEach { ci -> OnlineBooks.load(ctx,id,ci) { _,_ -> "原创章节 $ci" } }
        OnlineDownloads.start(ctx,id)
        until { OnlineBooks.downloadState(ctx,id).completed.size==1 }
        OnlineDownloads.cancel(id); until { !OnlineDownloads.running(id) }
        val paused=OnlineBooks.downloadState(ctx,id)
        assertEquals("paused",paused.state); assertEquals(e.chapters[1].url,paused.nextUrl)
        OnlineBooks.saveDownload(ctx,id,OnlineBooks.generation(id),paused.copy(state="running"))
        assertEquals("paused",OnlineDownloads.state(ctx,id).state)
        OnlineDownloads.start(ctx,id); until { !OnlineDownloads.running(id) }
        assertEquals("done",OnlineBooks.downloadState(ctx,id).state)
    }
    private fun illustratedBook(mixed: Boolean): Books.Meta {
        val file = File.createTempFile("picture-", ".epub", ctx.cacheDir)
        try {
            java.util.zip.ZipOutputStream(file.outputStream()).use { zip ->
                fun entry(path: String, body: String) {
                    zip.putNextEntry(java.util.zip.ZipEntry(path))
                    zip.write(body.toByteArray())
                    zip.closeEntry()
                }
                fun image(path: String, width: Int, height: Int, color: Int) {
                    val bitmap = android.graphics.Bitmap.createBitmap(width,height,android.graphics.Bitmap.Config.ARGB_8888)
                    val canvas = android.graphics.Canvas(bitmap)
                    canvas.drawColor(color)
                    val paint = android.graphics.Paint().apply { this.color = 0xfffaf0d4.toInt() }
                    canvas.drawCircle(width*.5f, height*.45f, width*.24f, paint)
                    paint.color = 0xff0c403b.toInt()
                    canvas.drawRect(width*.4f,height*.40f,width*.6f,height*.50f,paint)
                    zip.putNextEntry(java.util.zip.ZipEntry(path))
                    bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG,100,zip)
                    zip.closeEntry()
                    bitmap.recycle()
                }
                entry("META-INF/container.xml","""<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>""")
                entry("OPS/book.opf","""<package><metadata><title>绘本</title></metadata><manifest>
                    <item id="c" href="text/ch.xhtml" media-type="application/xhtml+xml"/>
                    <item id="d" href="tall.png" media-type="image/png"/>
                    </manifest><spine><itemref idref="c"/><itemref idref="d"/></spine></package>""")
                val head = if(mixed) "<h1>第一章</h1><p>雨过天青，远山浮现。</p>" else ""
                val tail = if(mixed) "<p>林梢最后一束光。</p>" else ""
                entry("OPS/text/ch.xhtml","""<html><body>$head<p><img src="../a%20b.png"/></p>$tail
                    <svg xmlns:xlink="http://www.w3.org/1999/xlink"><image xlink:href="../tall.png"/></svg>
                    <img src="../a%20b.png"/><img src="https://example.org/private.jpg"/><img src="missing.png"/>
                    </body></html>""")
                image("OPS/a b.png",720,480,0xffcb653b.toInt())
                image("OPS/tall.png",480,3600,0xff388995.toInt())
            }
            val done = CountDownLatch(1)
            val meta = Books.importEpub(ctx,android.net.Uri.fromFile(file),file.name,object:Books.ImportCallback {
                override fun onHeadReady(id:String) {}
                override fun onDone(id:String,ok:Boolean) { done.countDown() }
            })
            ids.add(meta.id)
            assertTrue(done.await(20,TimeUnit.SECONDS))
            assertTrue(meta.parsed)
            assertEquals(2,meta.chapterCount)
            return meta
        } finally { file.delete() }
    }
    @Test fun epubSparseContentsAndReimport() {
        val file = File.createTempFile("nav-", ".epub", ctx.cacheDir)
        try {
            java.util.zip.ZipOutputStream(file.outputStream()).use { zip ->
                fun add(path: String, body: String) {
                    zip.putNextEntry(java.util.zip.ZipEntry(path))
                    zip.write(body.toByteArray())
                    zip.closeEntry()
                }
                add("META-INF/container.xml","""<container><rootfile full-path="O/p.opf"/></container>""")
                add("O/p.opf","""<package><metadata><title>阅读测试</title></metadata><manifest>
                    <item id="ncx" href="N/toc.ncx" media-type="application/x-dtbncx+xml"/>
                    <item id="a" href="a.xhtml"/><item id="b" href="b.xhtml"/><item id="c" href="c.xhtml"/>
                    </manifest><spine toc="ncx"><itemref idref="a"/><itemref idref="b"/><itemref idref="c"/></spine></package>""")
                add("O/N/toc.ncx","""<ncx><navMap><navPoint><navLabel><text>开篇</text></navLabel><content src="../a.xhtml"/>
                    <navPoint><navLabel><text>23</text></navLabel><content src="../c.xhtml#here"/></navPoint>
                    </navPoint></navMap></ncx>""")
                add("O/a.xhtml","""<title>内部标题</title><p>风停了。</p><p>雨也停了。</p>""")
                add("O/b.xhtml","""<title>开篇</title><p>鸟飞了。</p><p>水面平静。</p>""")
                add("O/c.xhtml","""<p id="here">船到了。</p>""")
            }
            fun read(): Books.Handle {
                val done=CountDownLatch(1)
                var id=""
                Books.importEpub(ctx,android.net.Uri.fromFile(file),file.name,object:Books.ImportCallback {
                    override fun onHeadReady(id:String) {}
                    override fun onDone(book:String,ok:Boolean) { if (ok) id=book; done.countDown() }
                })
                assertTrue(done.await(20,TimeUnit.SECONDS))
                ids.add(id)
                return Books.open(ctx,id)!!
            }
            val h=read()
            assertEquals(listOf(0,2),h.catalogue)
            assertEquals(listOf("开篇","23"),h.catalogue.map { h.chapters[it].title })
            assertEquals("风停了。\n雨也停了。",h.chapterText(0))
            assertEquals("鸟飞了。\n水面平静。",h.chapterText(1))
            assertFalse(h.chapters[1].showHeading)
            assertEquals(2,h.adjacent(1,1))
            assertEquals(0,h.adjacent(2,-1))
            val mark=ReaderBookmark(chapter=1,offset=5,title="开篇",quote="水面",note="保留")
            val id=h.meta.id
            Prefs.get(ctx).saveBookmark(id,mark)
            Prefs.get(ctx).writeProgress(id,1,0,0.4f,5,-4,true)
            h.close()
            val reread=read()
            assertEquals(id,reread.meta.id)
            assertEquals(5,reread.savedAnchor!!.primaryCharOffset)
            assertEquals(mark,Prefs.get(ctx).bookmarks(id).single())
            reread.close()
        } finally { file.delete() }
    }
    @Test fun epubMixedOrderAndScroll() {
        val m = illustratedBook(true)
        val h = Books.open(ctx,m.id)!!
        assertEquals("雨过天青，远山浮现。\n\uFFFC\n林梢最后一束光。\n\uFFFC\n\uFFFC", h.chapterText(0))
        assertEquals(listOf(1,2,1),h.chapters[0].pictures.map { it.number })
        assertEquals(2,Books.illustrations(ctx,m.id).listFiles()!!.size)
        assertEquals(3600,h.chapters[1].pictures.single().height)
        assertTrue(h.findNext("最后",0,0)!!.charOffsetInChapter > h.chapterText(0).indexOf('\uFFFC'))
        h.close()
        val a = launch(m)
        Thread.sleep(450)
        screen("epub-mixed")
        val pixels = instrumentation.uiAutomation.takeScreenshot()
        assertTrue("First illustration not drawn", (0 until pixels.height step 8).any {
            pixels.getPixel(pixels.width/4,it) and 0xffffff == 0xcb653b
        })
        val view = a.findViewById<ScrollReaderView>(R.id.scrollReader)
        val py = (0 until pixels.height step 8).first {
            pixels.getPixel(pixels.width/4,it) and 0xffffff == 0xcb653b
        }
        tap(pixels.width/4f,py+16f)
        until { node("关闭大图") != null }
        clickText("关闭大图")
        pixels.recycle()
        instrumentation.runOnMainSync { view.gotoChapter(1) }
        Thread.sleep(450)
        screen("epub-scroll-end")
        assertTrue(view.isShown)
    }
    @Test fun epubMixedReversePaging() {
        Prefs.get(ctx).pageMode = "rtl"
        val m = illustratedBook(true)
        val a = launch(m)
        val view = a.findViewById<PagedView>(R.id.pagedReader)
        until { view.isShown && view.pageCount() > 0 }
        val colors = mutableListOf<Int>()
        for (page in 0 until view.pageCount()) {
            instrumentation.runOnMainSync { view.setPage(page) }
            Thread.sleep(380)
            screen("epub-rtl-$page")
            val pixels = instrumentation.uiAutomation.takeScreenshot()
            for (color in listOf(0xcb653b,0x388995)) {
                if ((0 until pixels.height step 6).any { y ->
                    pixels.getPixel(pixels.width/2,y) and 0xffffff == color
                }) colors.add(color)
            }
            pixels.recycle()
        }
        assertEquals(listOf(0xcb653b,0x388995,0xcb653b),colors)
        instrumentation.runOnMainSync { view.turn(true); view.turn(false) }
        assertEquals(0,view.curChapter)
        assertEquals(view.pageCount()-1,view.curPage)
    }
    @Test fun epubGalleryPagingAndZoom() {
        Prefs.get(ctx).pageMode = "ltr"
        val m = illustratedBook(false)
        val a = launch(m)
        val view = a.findViewById<PagedView>(R.id.pagedReader)
        until { view.isShown && view.pageCount() > 0 }
        assertEquals(3,view.pageCount())
        val bounds = Rect()
        instrumentation.runOnMainSync { view.getGlobalVisibleRect(bounds) }
        Thread.sleep(350)
        screen("epub-page")
        tap(bounds.exactCenterX(),bounds.exactCenterY())
        until { node("关闭大图") != null }
        screen("epub-viewer")
        val x=bounds.exactCenterX()
        val y=bounds.exactCenterY()
        val start=SystemClock.uptimeMillis()
        fun send(action:Int, radius:Float, count:Int) {
            val props=Array(count){ i -> MotionEvent.PointerProperties().apply { id=i; toolType=MotionEvent.TOOL_TYPE_FINGER } }
            val coords=Array(count){ i -> MotionEvent.PointerCoords().also { it.x=x+(if(i==0) -radius else radius); it.y=y; it.pressure=1f; it.size=1f } }
            val event=MotionEvent.obtain(start,SystemClock.uptimeMillis(),action,count,props,coords,0,0,1f,1f,0,0,android.view.InputDevice.SOURCE_TOUCHSCREEN,0)
            assertTrue(instrumentation.uiAutomation.injectInputEvent(event,true))
            event.recycle()
        }
        send(MotionEvent.ACTION_DOWN,45f,1)
        send(MotionEvent.ACTION_POINTER_DOWN or (1 shl MotionEvent.ACTION_POINTER_INDEX_SHIFT),45f,2)
        repeat(12) { send(MotionEvent.ACTION_MOVE,60f+it*12,2); Thread.sleep(18) }
        send(MotionEvent.ACTION_POINTER_UP or (1 shl MotionEvent.ACTION_POINTER_INDEX_SHIFT),192f,2)
        send(MotionEvent.ACTION_UP,192f,1)
        Thread.sleep(250)
        screen("epub-pinch")
        val pinched = instrumentation.uiAutomation.takeScreenshot()
        assertTrue("Pinch should enlarge picture beyond its original bounds",
            pinched.getPixel(pinched.width / 2,pinched.height / 4) and 0xffffff != 0)
        clickText("关闭大图")
        assertEquals(0,view.curPage)
        instrumentation.runOnMainSync { view.setPage(1) }
        Thread.sleep(300)
        assertEquals(2,view.captureAnchor().primaryCharOffset)
        screen("epub-tall")
        instrumentation.runOnMainSync { view.setPage(2) }
        assertEquals(4,view.captureAnchor().primaryCharOffset)
        instrumentation.runOnMainSync { view.turn(true) }
        Thread.sleep(300)
        assertEquals(1,view.curChapter)
        assertEquals(1,view.pageCount())
        screen("epub-direct")
        instrumentation.runOnMainSync { view.turn(false) }
        assertEquals(0,view.curChapter)
        assertEquals(2,view.curPage)
        instrumentation.runOnMainSync { a.finish() }
        instrumentation.waitForIdleSync()
        val reopened = launch(m).findViewById<PagedView>(R.id.pagedReader)
        assertEquals(2,reopened.curPage)
    }
    @Test fun testLargeCatalogueSearchCurrentAndOriginalReaderLayout() {
        val m=local(1000); val a=launch(m); menu(); click(R.id.btnCatalog)
        val list=a.findViewById<RecyclerView>(R.id.chapterList)
        assertEquals(1000,list.adapter!!.itemCount); assertTrue(list.childCount<40)
        assertFalse(a.findViewById<View>(R.id.bottomUi).isShown)
        instrumentation.runOnMainSync { list.scrollToPosition(999) }
        instrumentation.waitForIdleSync()
        until { list.findViewHolderForAdapterPosition(999) != null }
        val row = list.findViewHolderForAdapterPosition(999)!!.itemView
        val bounds = Rect()
        instrumentation.runOnMainSync {
            assertTrue(row.getGlobalVisibleRect(bounds))
            assertEquals(row.height,bounds.height())
        }
        screen("catalogue-last")
        click(row)
        until { Prefs.get(ctx).readProgress(m.id)?.optInt("ci")==999 }
        menu(); click(R.id.btnCatalog)
        instrumentation.runOnMainSync { a.findViewById<EditText>(R.id.catalogSearch).setText("998") }
        instrumentation.waitForIdleSync(); Thread.sleep(150)
        assertEquals(1,list.adapter!!.itemCount)
        click(list.getChildAt(0)); assertEquals(997,Prefs.get(ctx).readProgress(m.id)!!.getInt("ci"))
        menu(); click(R.id.btnCatalog); click(R.id.catalogCurrent)
        assertEquals(1000,list.adapter!!.itemCount)
        until { (0 until list.childCount).any { list.getChildAt(it).findViewById<TextView>(R.id.chapterName).text.toString().contains("998") } }
        click(R.id.sortPill)
        instrumentation.runOnMainSync { a.findViewById<EditText>(R.id.catalogSearch).setText("1000") }
        instrumentation.waitForIdleSync(); assertEquals(1,list.adapter!!.itemCount)
        assertTrue(list.getChildAt(0).findViewById<TextView>(R.id.chapterCache).text.toString().contains("缓存"))
        assertTrue(kotlin.math.abs(300*a.resources.displayMetrics.density-a.findViewById<View>(R.id.drawer).width)<=1f)
        screen("catalogue-search")
    }
    @Test fun testBookmarkFormCrossChapterJumpAndPagedReader() {
        val m=local(); val h=Books.open(ctx,m.id)!!
        val text=h.chapterText(4); val mark=ReaderBookmark(chapter=4,offset=100,title=h.chapters[4].title,quote=text.substring(100,125),note="跨章定位")
        Prefs.get(ctx).saveBookmark(m.id,mark); h.close()
        val a=launch(m); menu(); click(R.id.btnBookmark)
        until { node("保存")!=null }
        screen("bookmark-editor")
        clickText("保存"); until { Prefs.get(ctx).bookmarks(m.id).size==2 }
        click(R.id.btnCatalog); click(R.id.catalogBookmarks)
        until { instrumentation.uiAutomation.rootInActiveWindow?.findAccessibilityNodeInfosByText("跨章定位")?.isNotEmpty()==true }
        screen("bookmark-list")
        val n=instrumentation.uiAutomation.rootInActiveWindow.findAccessibilityNodeInfosByText("跨章定位").first()
        val r=Rect(); n.getBoundsInScreen(r); tap(r.exactCenterX(),r.exactCenterY())
        until { a.findViewById<ScrollReaderView>(R.id.scrollReader).visibleChapter()==4 }
        menu(); click(R.id.btnSettings)
        val modes=a.findViewById<ViewGroup>(R.id.pageModes)
        click(modes.getChildAt(1)); assertTrue(a.findViewById<PagedView>(R.id.pagedReader).isShown)
        assertEquals(4,a.findViewById<PagedView>(R.id.pagedReader).curChapter)
        val pg=a.findViewById<PagedView>(R.id.pagedReader)
        assertTrue(pg.captureAnchor().primaryCharOffset<=mark.offset)
        assertTrue(kotlin.math.abs(46*a.resources.displayMetrics.density-a.findViewById<View>(R.id.topBar).height)<=1f)
        screen("original-reader-pages")
    }
    @Test fun testIndependentLayoutSwitchAndPagedExcerptLongPress() {
        val m=local(); val a=launch(m); menu(); click(R.id.btnSettings); click(R.id.cardMore)
        val toggle=instrumentation.uiAutomation.rootInActiveWindow.findAccessibilityNodeInfosByText("本书独立排版").first { it.className.toString()=="android.widget.Switch" }
        val toggleRect=Rect(); toggle.getBoundsInScreen(toggleRect); tap(toggleRect.exactCenterX(),toggleRect.exactCenterY())
        assertTrue(Prefs.forBook(ctx,m.id).bookStyleEnabled)
        screen("book-style-switch")
        click(R.id.moreBack); click(R.id.fontPlus)
        assertEquals(6,Prefs.forBook(ctx,m.id).fontIdx); assertEquals(5,Prefs.get(ctx).fontIdx)
        click(a.findViewById<ViewGroup>(R.id.pageModes).getChildAt(1))
        // Close the existing menu with a centre tap, then long-press the original Canvas reader.
        val r=Rect(); a.findViewById<View>(R.id.viewport).getGlobalVisibleRect(r)
        tap(r.centerX().toFloat(),r.top+180f)
        val x=r.centerX().toFloat(); val y=r.top+400f; val now=SystemClock.uptimeMillis()
        instrumentation.sendPointerSync(MotionEvent.obtain(now,now,MotionEvent.ACTION_DOWN,x,y,0))
        Thread.sleep(750)
        instrumentation.sendPointerSync(MotionEvent.obtain(now,SystemClock.uptimeMillis(),MotionEvent.ACTION_UP,x,y,0))
        until { node("保存摘录")!=null }
        screen("paged-excerpt-selection")
        clickText("保存摘录"); clickText("保存")
        until { Prefs.get(ctx).bookmarks(m.id).size==1 }
        assertTrue(Prefs.get(ctx).bookmarks(m.id).single().quote.isNotBlank())
    }
    @Test fun testScrollTextSelectionSavesRawCharacterAnchor() {
        val m=local(); val a=launch(m)
        fun textViews(v: View): List<TextView> = if(v is TextView) listOf(v) else if(v is ViewGroup) (0 until v.childCount).flatMap { textViews(v.getChildAt(it)) } else emptyList()
        val body=textViews(a.findViewById(R.id.scrollReader)).first { it.text.length>200 }
        val r=Rect(); instrumentation.runOnMainSync { assertTrue(body.getGlobalVisibleRect(r)) }
        val x=r.left+240f; val y=r.top+30f; val now=SystemClock.uptimeMillis()
        instrumentation.sendPointerSync(MotionEvent.obtain(now,now,MotionEvent.ACTION_DOWN,x,y,0)); Thread.sleep(800)
        instrumentation.sendPointerSync(MotionEvent.obtain(now,SystemClock.uptimeMillis(),MotionEvent.ACTION_UP,x,y,0))
        until { node("保存摘录")!=null }
        val textNode=instrumentation.uiAutomation.rootInActiveWindow.findAccessibilityNodeInfosByText("第1封信").first { it.className.toString()=="android.widget.TextView" && it.text.length>20 }
        val selection=Bundle().apply {
            putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_START_INT,3)
            putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_END_INT,9)
        }
        assertTrue(textNode.performAction(AccessibilityNodeInfo.ACTION_SET_SELECTION,selection))
        screen("native-text-selection")
        clickText("保存摘录"); clickText("保存")
        until { Prefs.get(ctx).bookmarks(m.id).size==1 }
        val saved=Prefs.get(ctx).bookmarks(m.id).single()
        val h=Books.open(ctx,m.id)!!
        try { assertEquals(6,saved.quote.length); assertEquals(saved.quote,h.chapterText(saved.chapter).substring(saved.offset,saved.offset+saved.quote.length)) }
        finally { h.close() }
    }
    private fun onControl(id: Int) {
        instrumentation.runOnMainSync { assertTrue(reader!!.findViewById<View>(id).performClick()) }
        instrumentation.waitForIdleSync()
        Thread.sleep(250)
    }

    @Test fun testScrollBodyUsesSymmetricMarginsAndClearsTheFooter() {
        val book = local(count = 1)
        Prefs.get(ctx).apply { fontIdx = 4; marginXdpi = 16; bookFont = "system" }
        val activity = launch(book)
        instrumentation.runOnMainSync {
            val reader = activity.findViewById<ScrollReaderView>(R.id.scrollReader)
            val scroll = reader.getChildAt(0) as android.widget.ScrollView
            val content = scroll.getChildAt(0) as ViewGroup
            val chapter = content.findViewWithTag<ViewGroup>(0)
            val body = chapter.getChildAt(chapter.childCount - 1) as TextView
            val margin = 16.dp(activity)
            val expectedWidth = reader.width - 2 * margin

            assertEquals("Body layout must use the full reading width", expectedWidth, body.layout.width)
            val readerLocation = IntArray(2)
            val bodyLocation = IntArray(2)
            reader.getLocationInWindow(readerLocation)
            body.getLocationInWindow(bodyLocation)
            val left = bodyLocation[0] - readerLocation[0]
            assertEquals("Left margin", margin, left)
            assertEquals("Right margin", margin, reader.width - left - body.width)

            val footer = activity.findViewById<View>(R.id.bottomInfo)
            scroll.scrollTo(0, (content.height - scroll.height).coerceAtLeast(0))
            body.getLocationInWindow(bodyLocation)
            val footerLocation = IntArray(2)
            footer.getLocationInWindow(footerLocation)
            assertTrue("The footer must not cover the end of the chapter", bodyLocation[1] + body.height <= footerLocation[1] + 1)
        }
    }

    @Test fun testScrollReopenAndNightToggleKeepTheSameLineAndPixel() {
        val book = local()
        val activity = launch(book)
        val view = activity.findViewById<ScrollReaderView>(R.id.scrollReader)
        val scroll = view.getChildAt(0) as android.widget.ScrollView
        instrumentation.runOnMainSync { view.gotoChapter(3) }
        until { scroll.scrollY > 0 && view.visibleChapter() == 3 }
        instrumentation.waitForIdleSync()
        instrumentation.runOnMainSync { scroll.scrollBy(0, 1857) }
        instrumentation.waitForIdleSync()
        val before = view.captureAnchor()
        assertEquals(3, before.chapterIndex)
        assertTrue(before.primaryCharOffset > 100)

        repeat(2) {
            onControl(R.id.btnNight)
            instrumentation.waitForIdleSync()
            assertSamePosition(before, view.captureAnchor())
        }
        instrumentation.runOnMainSync { activity.finish() }
        instrumentation.waitForIdleSync()
        val reopened = launch(book).findViewById<ScrollReaderView>(R.id.scrollReader)
        assertSamePosition(before, reopened.captureAnchor())
    }

    private fun assertSamePosition(expected: ReadingAnchor, actual: ReadingAnchor) {
        assertEquals("chapter", expected.chapterIndex, actual.chapterIndex)
        assertEquals("raw offset", expected.primaryCharOffset, actual.primaryCharOffset)
        assertEquals("line pixel offset", expected.firstLineTopOffsetPx, actual.firstLineTopOffsetPx)
        assertEquals("body or heading", expected.inBody, actual.inBody)
    }

    @Test fun testScrollSearchJumpsAcrossChaptersAndShowsExactHighlight() {
        val book = local(12)
        val activity = launch(book)
        val view = activity.findViewById<ScrollReaderView>(R.id.scrollReader)
        val query = "第11封信第24段"
        onControl(R.id.btnSearchText)
        instrumentation.runOnMainSync { activity.findViewById<EditText>(R.id.etFindKeyword).setText(query) }
        onControl(R.id.btnFindNext)
        until { view.captureAnchor().chapterIndex == 10 }
        instrumentation.waitForIdleSync()
        instrumentation.runOnMainSync {
            val scroll = view.getChildAt(0) as android.widget.ScrollView
            val chapter = scroll.findViewWithTag<ViewGroup>(10)
            val body = chapter.getChildAt(chapter.childCount - 1) as TextView
            val spans = body.text as android.text.Spanned
            val highlight = spans.getSpans(0, spans.length, android.text.style.BackgroundColorSpan::class.java).single()
            val start = spans.getSpanStart(highlight)
            assertEquals(query, spans.subSequence(start, spans.getSpanEnd(highlight)).toString())
            val line = body.layout.getLineForOffset(start)
            val lineY = chapter.top + body.top + body.layout.getLineTop(line) - scroll.scrollY
            assertTrue(
                "Highlighted line y=$lineY, viewport=${scroll.height}, scroll=${scroll.scrollY}, chapter=${chapter.top}",
                lineY in 0..(scroll.height - 100)
            )
        }
        onControl(R.id.btnFindClose)
        instrumentation.runOnMainSync { activity.finish() }
        instrumentation.waitForIdleSync()
        val reopened = launch(book).findViewById<ScrollReaderView>(R.id.scrollReader)
        assertEquals(10, reopened.captureAnchor().chapterIndex)
        assertTrue(reopened.captureAnchor().primaryCharOffset > 700)
    }

    @Test fun testPagedSearchNightAndReopenKeepTheMatchedPage() {
        val book = local()
        Prefs.get(ctx).pageMode = "rtl"
        val activity = launch(book)
        val view = activity.findViewById<PagedView>(R.id.pagedReader)
        val query = "第4封信第26段"
        onControl(R.id.btnSearchText)
        instrumentation.runOnMainSync { activity.findViewById<EditText>(R.id.etFindKeyword).setText(query) }
        onControl(R.id.btnFindNext)
        until { view.captureAnchor().chapterIndex == 3 && view.ratio() > 0.35f }
        onControl(R.id.btnFindClose)
        val anchor = view.captureAnchor()
        val page = view.ratio()
        assertTrue(anchor.primaryCharOffset > 800)
        repeat(2) {
            onControl(R.id.btnNight)
            assertEquals(page, view.ratio(), 0.001f)
            assertSamePosition(anchor, view.captureAnchor())
        }
        instrumentation.runOnMainSync { activity.finish() }
        instrumentation.waitForIdleSync()
        val reopened = launch(book).findViewById<PagedView>(R.id.pagedReader)
        assertEquals(page, reopened.ratio(), 0.001f)
        assertSamePosition(anchor, reopened.captureAnchor())
    }

    @Test fun testOnlineDetailResumesByChapterUrlAfterDirectoryReorder() {
        val entry = online()
        val text = "河水流过石桥，远处山色渐青。\n".repeat(150)
        OnlineBooks.load(ctx, entry.meta.id, 1) { _, _ -> text }
        OnlineBooks.load(ctx, entry.meta.id, 0) { _, _ -> text }
        val handle = Books.open(ctx, entry.meta.id)!!
        try {
            assertTrue(handle.saveProgress(ReadingAnchor(1, 750), 0.4f))
        } finally {
            handle.close()
        }
        OnlineBooks.prepare(ctx, entry.book, entry.chapters.reversed())
        val detail = instrumentation.startActivitySync(
            Intent(ctx, SourceActivity::class.java).putExtra("online_book_id", entry.meta.id)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        ) as SourceActivity
        val monitor = instrumentation.addMonitor(ReaderActivity::class.java.name, null, false)
        try {
            clickText("开始阅读")
            val resumed = instrumentation.waitForMonitorWithTimeout(monitor, 15000) as ReaderActivity?
            assertNotNull(resumed)
            reader = resumed
            val view = resumed!!.findViewById<ScrollReaderView>(R.id.scrollReader)
            until { view.captureAnchor().let { it.chapterIndex == 0 && it.primaryCharOffset in 680..750 } }
        } finally {
            instrumentation.removeMonitor(monitor)
            instrumentation.runOnMainSync { detail.finish() }
        }
    }

    @Test fun testDownloadDialogPauseAndResumeUpdatesExistingDetailPage() {
        val original=online()
        val e=OnlineBooks.prepare(ctx,original.book,(1..8).map { SourceChapter("第${it}章","https://example.org/ch/$it") })
        e.chapters.indices.forEach { ci -> OnlineBooks.load(ctx,e.meta.id,ci) { _,_ -> "下载界面原创测试 $ci" } }
        val a=instrumentation.startActivitySync(Intent(ctx,SourceActivity::class.java).putExtra("online_book_id",e.meta.id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as SourceActivity
        try {
            clickText("下载全书"); clickText("暂停")
            until { !OnlineDownloads.running(e.meta.id) }
            assertEquals("paused",OnlineDownloads.state(ctx,e.meta.id).state)
            clickText("继续下载")
            until(12000) { !OnlineDownloads.running(e.meta.id) }
            assertEquals("done",OnlineDownloads.state(ctx,e.meta.id).state)
            until { node("下载全书")!=null }
            screen("source-download-complete")
        } finally { instrumentation.runOnMainSync { a.finish() }; instrumentation.waitForIdleSync() }
    }
}
