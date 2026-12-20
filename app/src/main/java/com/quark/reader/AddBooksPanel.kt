package com.quark.reader

import android.Manifest
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.text.format.Formatter
import android.view.*
import android.view.inputmethod.InputMethodManager
import android.widget.*
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.widget.doAfterTextChanged
import java.util.concurrent.Executors
import kotlin.math.roundToInt

internal class AddBooksPanel(private val a:MainActivity,private val root:FrameLayout,private val refresh:()->Unit){
    private val ink=0xff1b312f.toInt()
    private val green=0xff11695e.toInt()
    private val grey=0xff546865.toInt()
    private val mint=0xffe1f2ed.toInt()
    private val paper=0xfffafcfb.toInt()
    private val selected=linkedSetOf<Uri>()
    private var found=listOf<BookDiscovery.Item>()
    private var rows=listOf<BookDiscovery.Item>()
    private var busy=false
    private var scanning=false
    @Volatile private var epoch=0
    private val pool=Executors.newSingleThreadExecutor()
    private var tree:Uri?=null
    private var overlay:FrameLayout?=null
    private lateinit var sheet:LinearLayout
    private lateinit var status:TextView
    private lateinit var access:TextView
    private lateinit var confirm:TextView
    private lateinit var more:TextView
    private lateinit var entry:EditText
    private lateinit var spinner:ProgressBar
    private lateinit var list:ListView
    private lateinit var empty:TextView
    private fun dp(v:Int)=(a.resources.displayMetrics.density*v).roundToInt()
    private fun bg(c:Int,rad:Int)=GradientDrawable().apply {setColor(c);cornerRadius=dp(rad).toFloat()}
    private fun label(s:String,sp:Int=14,color:Int=ink,bold:Boolean=false)=TextView(a).apply{
        text=s;textSize=sp.toFloat();setTextColor(color);gravity=Gravity.CENTER_VERTICAL
        if(bold)setTypeface(null,Typeface.BOLD)
    }
    private fun line()=LinearLayout(a).apply{gravity=Gravity.CENTER_VERTICAL}
    private fun expand()=LinearLayout.LayoutParams(0,-2,1f)
    private fun chip(s:String,onTap:()->Unit)=label(s,13,green,true).apply{
        setPadding(dp(11),0,dp(11),0);minHeight=dp(42);gravity=Gravity.CENTER
        background=bg(mint,14);setOnClickListener{ if(!busy)onTap() }
    }
    private val documents=a.registerForActivityResult(ActivityResultContracts.OpenMultipleDocuments()){uris->
        if(uris.isNotEmpty()){ if(overlay==null)show();add(uris.distinct()) }
    }
    private val folder=a.registerForActivityResult(ActivityResultContracts.OpenDocumentTree()){uri->
        if(uri!=null){ tree=uri;if(overlay==null)show()else scan() }
    }
    private val permission=a.registerForActivityResult(ActivityResultContracts.RequestPermission()){ if(overlay!=null)scan() }
    private val manager=a.registerForActivityResult(ActivityResultContracts.StartActivityForResult()){if(overlay!=null)scan()}
    private fun authorize() {
        tree=null
        if(BookDiscovery.access(a)){scan();return}
        if(Build.VERSION.SDK_INT<30){permission.launch(Manifest.permission.READ_EXTERNAL_STORAGE);return}
        // Only open system settings on an explicit tap. Folder access is independent.
        androidx.appcompat.app.AlertDialog.Builder(a)
            .setTitle("扫描常用目录")
            .setMessage("系统的「所有文件访问权限」允许应用读写共享存储中的文件。觅览仅扫描下载、文档和电子书等目录，不修改原件。也可以只选一个目录。")
            .setPositiveButton("去设置"){_,_->
                runCatching { manager.launch(Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,Uri.parse("package:"+a.packageName))) }
                    .onFailure { Toast.makeText(a,"请用「选目录」授权一个文件夹",Toast.LENGTH_LONG).show() }
            }
            .setNegativeButton("只选目录"){_,_->folder.launch(null)}
            .show()
    }
    private fun dismissKeyboard(){
        (a.getSystemService(android.content.Context.INPUT_METHOD_SERVICE) as InputMethodManager)
            .hideSoftInputFromWindow(entry.windowToken,0)
        entry.clearFocus()
    }
    fun close():Boolean{
        val layer=overlay?:return false
        if(busy)return true
        dismissKeyboard()
        epoch++;overlay=null;selected.clear();found=emptyList();rows=emptyList()
        layer.animate().alpha(0f).setDuration(180).withEndAction { root.removeView(layer) }.start()
        sheet.animate().translationY(sheet.height*.24f).setDuration(180).start()
        return true
    }
    fun destroy(){epoch++;pool.shutdownNow();overlay=null}
    fun show(){
        if(overlay!=null)return
        val layer=FrameLayout(a).apply{
            elevation=dp(30).toFloat()
            setBackgroundColor(0x77061212);isClickable=true
            setOnClickListener {close()}
        }
        overlay=layer
        sheet=LinearLayout(a).apply{
            orientation=LinearLayout.VERTICAL;isClickable=true
            setPadding(dp(18),dp(10),dp(18),dp(14))
            background=bg(paper,26).apply {cornerRadii=FloatArray(8){if(it<4)dp(26).toFloat() else 0f}}
        }
        sheet.addView(View(a).apply {background=bg(0xffccd9d5.toInt(),2)},LinearLayout.LayoutParams(dp(38),dp(4)).apply {gravity=Gravity.CENTER_HORIZONTAL})
        val head=line()
        head.addView(label("添加书籍",22,ink,true),expand())
        head.addView(chip("书源搜索 ↗"){close();a.startActivity(Intent(a,SourceActivity::class.java))})
        head.addView(label("×",25,grey).apply{gravity=Gravity.CENTER;contentDescription="关闭";setOnClickListener {close()}},dp(42),dp(46))
        sheet.addView(head,-1,dp(60))
        entry=EditText(a).apply {
            hint="搜索文件名或文件夹";setHintTextColor(grey);textSize=15f;setTextColor(ink);setSingleLine()
            background=bg(0xffedf2f0.toInt(),14);setPadding(dp(14),0,dp(14),0)
            doAfterTextChanged {filter()}
        }
        sheet.addView(entry,-1,dp(46))
        val tools=line()
        access=chip("扫描常用目录"){
            if(tree!=null){tree=null;scan()}else authorize()
        }
        tools.addView(access)
        tools.addView(label("",12),expand())
        tools.addView(chip("选目录"){folder.launch(tree)})
        tools.addView(label("  "))
        tools.addView(chip("选文件"){pick()})
        sheet.addView(tools,-1,dp(62))
        val state=line()
        status=label("",12,grey)
        state.addView(status,expand())
        spinner=ProgressBar(a)
        state.addView(spinner,dp(21),dp(21))
        sheet.addView(state,-1,dp(34))
        val viewport=FrameLayout(a)
        list=ListView(a).apply{adapter=files;divider=null;isVerticalScrollBarEnabled=false}
        list.setOnItemClickListener { _,_,i,_->
            if(!busy&&i in rows.indices){
                val u=rows[i].uri
                if(!selected.remove(u)){
                    if(selected.size==9){ Toast.makeText(a,"一次最多添加 9 本",Toast.LENGTH_SHORT).show();return@setOnItemClickListener }
                    selected.add(u)
                }
                update()
            }
        }
        empty=label("",14,grey).apply{gravity=Gravity.CENTER;setLineSpacing(dp(4).toFloat(),1f)}
        viewport.addView(list);viewport.addView(empty);list.emptyView=empty
        list.setOnTouchListener { _,_ -> if(entry.hasFocus())dismissKeyboard();false }
        sheet.addView(viewport,LinearLayout.LayoutParams(-1,0,1f))
        sheet.addView(View(a).apply{setBackgroundColor(0xffdae4e0.toInt())},-1,dp(1))
        sheet.addView(label("部分txt、epub文件可能存于应用内部存储私有目录，需要另存为于共享存储空间",12,grey).apply{
            setPadding(0,dp(10),0,dp(11));setLineSpacing(dp(2).toFloat(),1f)
        })
        val actions=line()
        confirm=label("确认添加",15,Color.WHITE,true).apply{
            background=bg(green,15);gravity=Gravity.CENTER;tag="confirmBooks"
            setOnClickListener{add(selected.toList())}
        }
        more=label("其他形式文件添加\n支持 ZIP、RAR\nWord、PDF 纯文本解析",12,green,true).apply{
            gravity=Gravity.CENTER;background=bg(mint,15);setPadding(dp(5),dp(5),dp(5),dp(5))
            setOnClickListener{pick()}
        }
        actions.addView(confirm,LinearLayout.LayoutParams(0,-1,1f).apply{rightMargin=dp(9)})
        actions.addView(more,LinearLayout.LayoutParams(0,-1,1.8f))
        sheet.addView(actions,-1,dp(if(a.resources.configuration.fontScale>1.15f)98 else 72))
        layer.addView(sheet,FrameLayout.LayoutParams(-1,-1,Gravity.BOTTOM).apply{topMargin=dp(32)})
        root.addView(layer,FrameLayout.LayoutParams(-1,-1))
        layer.alpha=0f;layer.animate().alpha(1f).setDuration(210).start()
        sheet.translationY=dp(110).toFloat()
        sheet.animate().translationY(0f).setDuration(310).setInterpolator(android.view.animation.DecelerateInterpolator(2f)).start()
        scan()
    }
    private fun pick(){
        // Many providers report RAR or Office files as application/octet-stream.
        documents.launch(arrayOf("*/*"))
    }
    private var summary=""
    private fun scan(){
        if(busy)return
        val id=++epoch
        val choice=tree
        selected.clear();found=emptyList();scanning=true
        access.text=when {
            choice!=null->"返回常用目录"
            BookDiscovery.access(a)->"重新扫描"
            Build.VERSION.SDK_INT>=30->"扫描常用目录"
            else->"授权扫描"
        }
        summary="正在扫描 TXT 和 EPUB"
        filter()
        pool.execute {
            val result=runCatching { BookDiscovery.scan(a.applicationContext,choice){id!=epoch} }
            a.runOnUiThread{
                if(id!=epoch||overlay==null)return@runOnUiThread
                scanning=false
                found=result.getOrNull()?.files.orEmpty()
                summary=when {
                    result.isFailure->"读取受限，请选择目录或文件"
                    result.getOrNull()?.limited==true->"仅显示部分结果，可缩小扫描范围"
                    choice!=null->"所选目录"
                    else->"下载、文档、电子书等目录"
                }
                filter()
            }
        }
    }
    private fun filter(){
        val q=entry.text.toString().trim()
        rows=found.filter {q.isEmpty()||it.name.contains(q,true)||it.dir.contains(q,true)}
        if(!busy)status.text=if(scanning)summary else "$summary  ·  "+rows.size+" 项"
        empty.text=when {
            scanning->"正在读取文件列表…"
            q.isNotEmpty()->"没有匹配的文件"
            else->"这里还没有可见的 TXT 或 EPUB\n可选目录扫描，或直接选择文件"
        }
        update()
    }
    private fun update(){
        files.notifyDataSetChanged()
        spinner.visibility=if(busy||scanning)View.VISIBLE else View.GONE
        confirm.isEnabled=selected.isNotEmpty()&&!busy
        confirm.alpha=if(confirm.isEnabled)1f else .48f
        confirm.text=if(busy)"正在添加" else if(selected.isEmpty())"确认添加" else "确认添加 ("+selected.size+")"
        more.isEnabled=!busy;entry.isEnabled=!busy
        if(busy)empty.text=""
    }
    private fun add(uris:List<Uri>){
        if(busy||uris.isEmpty())return
        dismissKeyboard()
        busy=true;scanning=false;epoch++;update()
        status.text="准备添加…"
        LocalBookImport.start(a,uris,{if(overlay!=null)status.text=it},{result->
            if(overlay==null||a.isDestroyed||a.isFinishing)return@start
            busy=false;refresh()
            if(result.contains('\n')){
                selected.clear();filter()
                androidx.appcompat.app.AlertDialog.Builder(a).setTitle(result.substringBefore('\n')).setMessage(result.substringAfter('\n')).setPositiveButton("知道了",null).show()
            }else{
                close();Toast.makeText(a,result,Toast.LENGTH_SHORT).show()
            }
        })
    }
    private val files=object:BaseAdapter(){
        override fun getCount()=rows.size
        override fun getItem(position:Int)=rows[position]
        override fun getItemId(position:Int)=position.toLong()
        override fun getView(position:Int,convertView:View?,parent:ViewGroup):View {
            val row=convertView as? LinearLayout ?: line().apply{
                setPadding(dp(5),dp(9),dp(5),dp(9));minimumHeight=dp(72)
                addView(label("",11,green,true).apply{gravity=Gravity.CENTER},dp(47),dp(49))
                val labels=LinearLayout(a).apply{
                    orientation=LinearLayout.VERTICAL;setPadding(dp(12),0,dp(6),0)
                    addView(label("",15,ink,true).apply { maxLines=2;ellipsize=android.text.TextUtils.TruncateAt.END })
                    addView(label("",12,grey).apply {setPadding(0,dp(4),0,0);setSingleLine();ellipsize=android.text.TextUtils.TruncateAt.MIDDLE})
                }
                addView(labels,expand())
                addView(label("",15,Color.WHITE,true).apply{gravity=Gravity.CENTER},dp(23),dp(23))
            }
            val book=getItem(position)
            val on=book.uri in selected
            val ext=book.name.substringAfterLast('.').uppercase()
            (row.getChildAt(0) as TextView).apply{
                text=ext;background=bg(if(ext=="TXT")mint else 0xfff6ecda.toInt(),9)
                setTextColor(if(ext=="TXT")green else 0xff87541a.toInt())
            }
            val labels=row.getChildAt(1) as LinearLayout
            (labels.getChildAt(0) as TextView).text=book.name.substringBeforeLast('.')
            (labels.getChildAt(1) as TextView).text=book.dir+if(book.size>=0)"  ·  "+Formatter.formatShortFileSize(a,book.size)else ""
            (row.getChildAt(2) as TextView).apply {
                text=if(on)"✓" else "";contentDescription=if(on)"已选中" else "未选中"
                background=bg(if(on)green else Color.TRANSPARENT,13).apply{setStroke(dp(1),if(on)green else 0xffa5b7b3.toInt())}
            }
            row.background=bg(if(on)0xffeff7f3.toInt() else Color.TRANSPARENT,12)
            return row
        }
    }
}
