package com.quark.reader

import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.widget.*
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.Future

class SourceActivity : AppCompatActivity() {
    private val executor = Executors.newFixedThreadPool(3)
    private var task: Future<*>? = null
    private var generation = 0
    private lateinit var root: LinearLayout
    private lateinit var body: LinearLayout
    private lateinit var status: TextView
    private lateinit var query: EditText
    private lateinit var filter: TextView
    private var selectedSource: String? = null
    private var results = mutableListOf<SourceBook>()
    private var page = 1
    private var current: OnlineBooks.Entry? = null
    private var reversed = false
    private val accent = 0xff2679ac.toInt()
    private val settings by lazy { getSharedPreferences("online_ui", 0) }
    private val coverCache = android.util.LruCache<String,android.graphics.Bitmap>(8)
    private val downloadHandler=android.os.Handler(android.os.Looper.getMainLooper())
    private var downloadStamp=""
    private val downloadTick=object: Runnable {
        override fun run() {
            val e=current
            if(e!=null) {
                val d=OnlineDownloads.state(this@SourceActivity,e.meta.id)
                val stamp="${e.meta.id}:${d.state}:${d.completed.size}:${OnlineDownloads.running(e.meta.id)}"
                if(stamp!=downloadStamp) {
                    downloadStamp=stamp
                    body.findViewWithTag<TextView>("download-button")?.text=OnlineDownloadUi.label(this@SourceActivity,e.meta.id)
                    status.text="${e.book.source.name} · ${OnlineBooks.downloaded(this@SourceActivity,e.meta.id)}/${e.chapters.size} 章已缓存"
                }
            }
            downloadHandler.postDelayed(this,1000)
        }
    }
    private val importFile = registerForActivityResult(androidx.activity.result.contract.ActivityResultContracts.OpenDocument()) { uri ->
        if(uri!=null) work("导入书源…", { contentResolver.openInputStream(uri)!!.use { stream ->
            val out=java.io.ByteArrayOutputStream(); val buffer=ByteArray(8192)
            while(true) { val n=stream.read(buffer); if(n<0) break; require(out.size()+n<=2*1024*1024) { "书源文件超过 2 MB" }; out.write(buffer,0,n) }
            SourceStore.importJson(this,out.toString("UTF-8"))
        } }, { message(it); showSources() })
    }
    private val exportFile = registerForActivityResult(androidx.activity.result.contract.ActivityResultContracts.CreateDocument("application/json")) { uri ->
        if(uri!=null) work("导出…", { contentResolver.openOutputStream(uri)!!.use { it.write(JSONArray(SourceStore.load(this).map { s -> s.raw }).toString(2).toByteArray()) }; "已导出书源" }, { message(it) })
    }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        root=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL; setBackgroundColor(0xfff6f8fa.toInt()) }
        setContentView(root); SafeSystemBars.install(this,root)
        androidx.core.view.WindowCompat.getInsetsController(window,root).apply { isAppearanceLightStatusBars=true; isAppearanceLightNavigationBars=true }
        val bar=LinearLayout(this).apply { gravity=Gravity.CENTER_VERTICAL; setPadding(8.dp(this@SourceActivity),8.dp(this@SourceActivity),8.dp(this@SourceActivity),8.dp(this@SourceActivity)) }
        bar.addView(button("‹") { goBack() },LinearLayout.LayoutParams(44.dp(this),48.dp(this)))
        filter=button("全部 ▾") { chooseSource() }; bar.addView(filter)
        query=EditText(this).apply { hint="书名或作者"; textSize=16f; setSingleLine(); imeOptions=EditorInfo.IME_ACTION_SEARCH; background=round(Color.WHITE); setPadding(12.dp(this@SourceActivity),0,8.dp(this@SourceActivity),0)
            setOnEditorActionListener { _, action, _ -> if(action==EditorInfo.IME_ACTION_SEARCH) { search(); true } else false }
        }
        bar.addView(query,LinearLayout.LayoutParams(0,48.dp(this),1f))
        bar.addView(button("⋮") { menu() },LinearLayout.LayoutParams(44.dp(this),48.dp(this)))
        root.addView(bar)
        status=label("",13f).apply { setPadding(16.dp(this@SourceActivity),4.dp(this@SourceActivity),16.dp(this@SourceActivity),4.dp(this@SourceActivity)); setOnClickListener { cancel(); text="已停止" } }
        root.addView(status)
        body=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL }; root.addView(body,LinearLayout.LayoutParams(-1,0,1f))
        showHistory()
        intent.getStringExtra("online_book_id")?.let { id -> OnlineBooks.get(this,id)?.let { current=it; showDetail() } }
    }
    private fun round(color: Int) = GradientDrawable().apply { setColor(color); cornerRadius=14.dp(this@SourceActivity).toFloat() }
    private fun label(value: String,size: Float=16f) = TextView(this).apply { text=value; textSize=size; setTextColor(0xff25394a.toInt()); setPadding(16.dp(this@SourceActivity),12.dp(this@SourceActivity),16.dp(this@SourceActivity),12.dp(this@SourceActivity)) }
    private fun button(value: String, action: ()->Unit) = label(value,15f).apply { gravity=Gravity.CENTER; minHeight=48.dp(this@SourceActivity); setTextColor(accent); setOnClickListener { action() } }
    private fun message(value: String) { if(!isFinishing) AlertDialog.Builder(this).setMessage(value).setPositiveButton("好",null).show() }
    private fun cancel() { generation++; task?.cancel(true); task=null }
    private fun <T> work(title: String, run: ()->T, finish: (T)->Unit) {
        cancel(); val token=generation; status.text=title+" · 点此停止"
        task=executor.submit { val result=runCatching(run); runOnUiThread {
            if(token==generation && !isFinishing && !isDestroyed) {
                status.text=""; result.onSuccess(finish).onFailure { message(it.message ?: "操作失败") }
            }
        } }
    }
    private fun history(): List<String> = runCatching { val a=JSONArray(settings.getString("history","[]")); (0 until a.length()).map { a.getString(it) } }.getOrDefault(emptyList())
    private fun showHistory() {
        current=null; body.removeAllViews()
        val row=LinearLayout(this); row.addView(label("最近搜索"),LinearLayout.LayoutParams(0,-2,1f)); row.addView(button("清空") { settings.edit().remove("history").apply(); showHistory() }); body.addView(row)
        history().forEach { word -> body.addView(button(word) { query.setText(word); search() }) }
        if(SourceStore.load(this).isEmpty()) body.addView(button("导入书源") { showSources() })
    }
    private fun chooseSource() {
        val sources=SourceStore.load(this).filter { it.enabled }
        AlertDialog.Builder(this).setTitle("搜索范围").setItems((listOf("全部")+sources.map { it.name }).toTypedArray()) { _,i ->
            selectedSource=if(i==0) null else sources[i-1].id; filter.text=if(i==0) "全部 ▾" else sources[i-1].name.take(6)+" ▾"
        }.show()
    }
    private fun search(more: Boolean=false) {
        val keyword=query.text.toString().trim(); if(keyword.isEmpty()) return
        val sources=SourceStore.load(this).filter { it.enabled && (selectedSource==null || selectedSource==it.id) }
        if(sources.isEmpty()) { message("请先导入并启用书源"); showSources(); return }
        settings.edit().putString("history",JSONArray((listOf(keyword)+history()).distinct().take(12)).toString()).apply()
        (getSystemService(INPUT_METHOD_SERVICE) as android.view.inputmethod.InputMethodManager).hideSoftInputFromWindow(query.windowToken,0)
        cancel(); val token=generation; if(!more) { results.clear(); page=1 }; current=null
        showResults(); status.text="搜索中 · 点此停止"
        task=executor.submit {
            val failures=mutableListOf<String>()
            for((index,source) in sources.withIndex()) {
                if(Thread.currentThread().isInterrupted) return@submit
                val found=runCatching { SourceEngine.search(source,keyword,page) }
                found.exceptionOrNull()?.let { failures.add("${source.name}：${it.message}") }
                runOnUiThread { if(token==generation && !isDestroyed) {
                    found.getOrNull()?.let { results.addAll(it); results=results.distinctBy { b -> b.source.id+b.url }.toMutableList() }
                    showResults(); status.text="${index+1}/${sources.size} 个书源 · ${results.size} 条结果 · 点此停止"
                } }
            }
            runOnUiThread { if(token==generation && !isDestroyed) {
                status.text="${results.size} 条结果"+if(failures.isEmpty()) "" else " · ${failures.size} 个源失败（点此查看）"
                status.setOnClickListener { if(failures.isNotEmpty()) message(failures.joinToString("\n\n")) }
            } }
        }
        status.setOnClickListener { cancel(); status.text="已停止 · ${results.size} 条结果" }
    }
    private fun groupKey(b: SourceBook) = ShelfSearch.normalize(b.title)+"|"+ShelfSearch.normalize(b.author)
    private fun showResults() {
        body.removeAllViews()
        val groups=results.groupBy(::groupKey).values.toList()
        val list=RecyclerView(this).apply { layoutManager=LinearLayoutManager(this@SourceActivity); adapter=Rows(groups.size,{ index ->
            val group=groups[index]; val b=group.first(); "${b.title}  · ${group.size} 源\n${b.author.ifBlank { "佚名" }} · ${b.source.name}"
        }, { index -> openDetail(groups[index].first()) }, { index -> groups[index].first() }) }
        body.addView(list,LinearLayout.LayoutParams(-1,0,1f))
        body.addView(button("加载更多") { page++; search(true) })
        if(groups.isEmpty()) status.text="暂无结果"
    }
    private fun openDetail(book: SourceBook) {
        work("加载书籍与目录…", {
            val detailed=SourceEngine.detail(book); OnlineBooks.prepare(this,detailed,SourceEngine.chapters(detailed))
        }) { entry -> current=entry; reversed=false; showDetail() }
    }
    private fun showDetail() {
        val entry=current ?: return; val b=entry.book
        body.removeAllViews(); status.text="${b.source.name} · ${OnlineBooks.downloaded(this,entry.meta.id)}/${entry.chapters.size} 章已缓存"
        val info=label("${b.title}\n${b.author.ifBlank { "佚名" }}\n\n${b.intro}",15f).apply { maxLines=8; ellipsize=android.text.TextUtils.TruncateAt.END; setOnClickListener { message(b.intro.ifBlank { "暂无简介" }) } }
        val introRow=LinearLayout(this).apply { gravity=Gravity.CENTER_VERTICAL }
        introRow.addView(cover(b),LinearLayout.LayoutParams(76.dp(this),108.dp(this)).apply { setMargins(16.dp(this@SourceActivity),8.dp(this@SourceActivity),0,8.dp(this@SourceActivity)) })
        introRow.addView(info,LinearLayout.LayoutParams(0,-2,1f)); body.addView(introRow)
        val tools=LinearLayout(this)
        tools.addView(button("${entry.chapters.size} 章 · ${if(reversed) "倒序" else "正序"}") { reversed=!reversed; showDetail() },LinearLayout.LayoutParams(0,-2,1f))
        tools.addView(button("刷新") { openDetail(b) }); tools.addView(button(OnlineDownloadUi.label(this,entry.meta.id)) { download() }.apply { tag="download-button" }); tools.addView(button("⋮") { detailMenu() }); body.addView(tools)
        val indices=entry.chapters.indices.let { if(reversed) it.reversed().toList() else it.toList() }
        val list=RecyclerView(this).apply { layoutManager=LinearLayoutManager(this@SourceActivity); adapter=Rows(indices.size,{ n -> entry.chapters[indices[n]].title }, { n -> read(indices[n]) }) }
        body.addView(list,LinearLayout.LayoutParams(-1,0,1f))
        val bottom=LinearLayout(this).apply { background=round(Color.WHITE) }
        bottom.addView(button("换源") { switchSource() },LinearLayout.LayoutParams(0,-2,1f))
        bottom.addView(button("开始阅读") { read() },LinearLayout.LayoutParams(0,-2,1f))
        bottom.addView(button(if(OnlineBooks.isAdded(this,entry.meta.id)) "已在书架" else "加入书架") {
            runCatching { OnlineBooks.add(this,entry) }.onSuccess { showDetail() }.onFailure { message(it.message.orEmpty()) }
        },LinearLayout.LayoutParams(0,-2,1f)); body.addView(bottom)
    }
    private fun read(ci: Int? = null) {
        val entry = current ?: return
        val reader = Intent(this, ReaderActivity::class.java)
            .putExtra(ReaderActivity.EXTRA_BOOK_ID, entry.meta.id)
        if (ci != null) reader.putExtra(ReaderActivity.EXTRA_START_CHAPTER, ci)
        startActivity(reader)
    }
    private fun switchSource() {
        val e=current ?: return
        val alternatives=results.filter { ShelfSearch.normalize(it.title)==ShelfSearch.normalize(e.book.title) }
        AlertDialog.Builder(this).setTitle("换源").setItems((alternatives.map { it.source.name }+"重新搜索此书").toTypedArray()) { _,index ->
            if(index==alternatives.size) { query.setText(e.book.title); selectedSource=null; filter.text="全部 ▾"; search() } else openDetail(alternatives[index])
        }.show()
    }
    private fun download() {
        val e=current ?: return
        if(!OnlineBooks.isAdded(this,e.meta.id)) { message("请先加入书架，再下载离线章节"); return }
        OnlineDownloadUi.show(this,e.meta.id) { if(current?.meta?.id==e.meta.id) showDetail() }
    }
    private fun detailMenu() {
        val e=current ?: return
        AlertDialog.Builder(this).setItems(arrayOf("清除章节缓存", "搜索作者", "分享书籍链接", "打开网站", "查看书源规则")) { _,which -> when(which) {
            0 -> AlertDialog.Builder(this).setMessage("清除本书已下载章节？书架和进度保留。").setNegativeButton("取消",null).setPositiveButton("清除") { _,_ -> OnlineBooks.clearCache(this,e.meta.id); showDetail() }.show()
            1 -> { query.setText(e.book.author); search() }
            2 -> startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,e.book.title+"\n"+e.book.url),"分享书籍"))
            3 -> runCatching { startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(e.book.url))) }.onFailure { message("没有可用浏览器") }
            4 -> editSource(e.book.source)
        } }.show()
    }
    private fun menu() {
        AlertDialog.Builder(this).setItems(arrayOf("搜索", "书源设置", "导入 JSON 文件", "粘贴 JSON / 链接", "导出书源")) { _,which -> when(which) {
            0 -> search(); 1 -> showSources(); 2 -> importFile.launch(arrayOf("application/json","text/plain","application/octet-stream")); 3 -> paste(); 4 -> exportFile.launch("FindReader-sources.json")
        } }.show()
    }
    private fun showSources() {
        val sources=SourceStore.load(this)
        AlertDialog.Builder(this).setTitle("书源设置 · ${sources.size}")
            .setItems((sources.map { (if(it.enabled) "● " else "○ ")+it.name }+listOf("导入文件", "粘贴 JSON / 链接", "导入预置书源")).toTypedArray()) { _,index ->
                if(index<sources.size) sourceActions(sources[index]) else when(index-sources.size) {
                    0 -> importFile.launch(arrayOf("*/*")); 1 -> paste(); 2 -> work("导入预置…", { SourceStore.importJson(this,assets.open("book-sources.json").bufferedReader().use { it.readText() }) }, { message(it); showSources() })
                }
            }.setNegativeButton("关闭",null).show()
    }
    private fun sourceActions(source: BookSource) {
        AlertDialog.Builder(this).setTitle(source.name).setItems(arrayOf(if(source.enabled) "停用" else "启用", "编辑规则", "测试搜索", "删除")) { _,index -> when(index) {
            0 -> { source.raw.put("enable",!source.enabled); SourceStore.save(this,SourceStore.load(this).map { if(it.id==source.id) source else it }); showSources() }
            1 -> editSource(source)
            2 -> { selectedSource=source.id; filter.text=source.name.take(6)+" ▾"; if(query.text.isBlank()) query.setText("世界"); search() }
            3 -> AlertDialog.Builder(this).setMessage("删除「${source.name}」？已在书架的书籍不受影响。").setNegativeButton("取消",null).setPositiveButton("删除") { _,_ -> SourceStore.save(this,SourceStore.load(this).filter { it.id!=source.id }); showSources() }.show()
        } }.show()
    }
    private fun paste(source: BookSource?=null) {
        val input=EditText(this).apply { textSize=13f; minLines=4; maxLines=14; gravity=Gravity.TOP; setText(source?.raw?.toString(2).orEmpty()); hint="粘贴书源 JSON 或 HTTPS 链接" }
        val dialog=AlertDialog.Builder(this).setTitle(if(source==null) "导入书源" else "编辑规则").setView(input).setNegativeButton("取消",null).setPositiveButton("保存",null).create()
        dialog.setOnShowListener { dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            val text=input.text.toString().trim(); dialog.dismiss()
            work("校验书源…", {
                val json=if(text.startsWith("https://") || text.startsWith("http://")) SourceEngine.fetch(BookSource(JSONObject().put("bookSourceUrl",text)),text) else text
                SourceStore.importJson(this,json)
            }, { message(it); showSources() })
        } }; dialog.show()
    }
    private fun editSource(source: BookSource) = paste(source)
    private fun goBack() { cancel(); if(current!=null) { current=null; showResults() } else finish() }
    @Deprecated("Deprecated in Java") override fun onBackPressed() = goBack()
    override fun onResume() { super.onResume(); downloadStamp=""; downloadHandler.post(downloadTick) }
    override fun onPause() { downloadHandler.removeCallbacksAndMessages(null); super.onPause() }
    override fun onDestroy() { downloadHandler.removeCallbacksAndMessages(null); cancel(); executor.shutdownNow(); super.onDestroy() }
    private fun cover(book: SourceBook) = ImageView(this).apply {
        scaleType=ImageView.ScaleType.CENTER_CROP; background=round(0xffdce8ee.toInt()); contentDescription=book.title+"封面"; tag=book.cover
        val target=this
        val cached=coverCache.get(book.cover)
        if(cached!=null) setImageBitmap(cached)
        else if(book.cover.isNotBlank()) executor.execute {
            val bitmap=runCatching {
                val response=org.jsoup.Jsoup.connect(book.cover).header("Referer",book.source.url).userAgent("Mozilla/5.0").ignoreContentType(true).timeout(12000).maxBodySize(1024*1024).execute()
                val bytes=response.bodyAsBytes()
                val opts=android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds=true }
                android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.size,opts)
                opts.inSampleSize=(maxOf(opts.outWidth,opts.outHeight)/320).coerceAtLeast(1); opts.inJustDecodeBounds=false
                android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.size,opts)
            }.getOrNull()
            runOnUiThread { if(!isDestroyed && target.tag==book.cover && bitmap!=null) { coverCache.put(book.cover,bitmap); target.setImageBitmap(bitmap) } }
        }
    }
    private inner class Rows(private val count: Int,private val text: (Int)->String,private val click: (Int)->Unit,private val book: ((Int)->SourceBook)?=null): RecyclerView.Adapter<Rows.Holder>() {
        inner class Holder(val row: LinearLayout,val label: TextView): RecyclerView.ViewHolder(row)
        override fun getItemCount()=count
        override fun onCreateViewHolder(parent: ViewGroup,viewType: Int): Holder {
            val row=LinearLayout(this@SourceActivity).apply { gravity=Gravity.CENTER_VERTICAL; minimumHeight=64.dp(this@SourceActivity); background=round(Color.WHITE); layoutParams=RecyclerView.LayoutParams(-1,-2).apply { setMargins(12.dp(this@SourceActivity),3.dp(this@SourceActivity),12.dp(this@SourceActivity),3.dp(this@SourceActivity)) } }
            val label=label(""); row.addView(label,LinearLayout.LayoutParams(0,-2,1f)); return Holder(row,label)
        }
        override fun onBindViewHolder(holder: Holder,position: Int) {
            holder.label.text=text(position); holder.row.setOnClickListener { click(position) }
            if(holder.row.childCount>1) holder.row.removeViewAt(0)
            book?.invoke(position)?.let { b -> holder.row.addView(cover(b),0,LinearLayout.LayoutParams(54.dp(this@SourceActivity),76.dp(this@SourceActivity)).apply { setMargins(10.dp(this@SourceActivity),10.dp(this@SourceActivity),0,10.dp(this@SourceActivity)) }) }
        }
    }
}
