package com.quark.reader

import android.content.Context
import android.graphics.Typeface
import android.text.InputFilter
import android.view.Gravity
import android.view.ViewGroup
import android.widget.*
import androidx.appcompat.app.AlertDialog
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView

/** Secondary panels only: the existing reader and shelf keep their original rendering. */
class ReaderBookmarkUi(
    private val ctx: Context,
    private val handle: () -> Books.Handle?,
    private val anchor: () -> ReadingAnchor,
    private val theme: () -> ThemeSpec,
    private val jump: (ReaderBookmark) -> Unit
) {
    private val prefs get() = Prefs.get(ctx)
    private fun canSave(h: Books.Handle) = h.meta.kind != "online" || OnlineBooks.isAdded(ctx,h.meta.id)
    fun add(ci: Int = anchor().chapterIndex, offset: Int = anchor().primaryCharOffset, quote: String? = null) {
        val h=handle() ?: return
        if(!canSave(h)) { toast("加入书架后可保存书签"); return }
        val text=if(h.meta.kind=="online") OnlineBooks.cached(ctx,h.meta.id,ci) else h.chapterText(ci)
        if(text==null) { toast("本章尚未加载完成"); return }
        val start=offset.coerceIn(0,text.length)
        edit(ReaderBookmark(chapter=ci,url=if(h.meta.kind=="online") OnlineBooks.get(ctx,h.meta.id)?.chapters?.getOrNull(ci)?.url.orEmpty() else "",
            offset=start,title=h.chapters.getOrNull(ci)?.title.orEmpty(),quote=(quote ?: text.substring(start).substringBefore('\n').take(160)).take(2000).takeUnless { it == "\uFFFC" }.orEmpty()))
    }
    fun pick(ci: Int, offset: Int) {
        val h=handle() ?: return
        val raw=if(h.meta.kind=="online") OnlineBooks.cached(ctx,h.meta.id,ci) else h.chapterText(ci)
        if(raw.isNullOrBlank()) { toast("本章尚未加载完成"); return }
        if (h.chapters.getOrNull(ci)?.pictures?.isNotEmpty() == true) {
            val position = if (raw.getOrNull(offset) == '\uFFFC') offset else offset - 1
            if (raw.getOrNull(position) == '\uFFFC') { add(ci,position,""); return }
        }
        val range=ReadingTools.excerptRange(raw,offset)
        val start=range.first; val end=range.last+1
        val text=TextView(ctx).apply { this.text=raw.substring(start,end); textSize=17f; setTextIsSelectable(true); setPadding(20.dp(ctx),16.dp(ctx),20.dp(ctx),16.dp(ctx)) }
        AlertDialog.Builder(ctx).setTitle("选择摘录").setView(ScrollView(ctx).apply { addView(text) })
            .setNegativeButton("取消",null).setPositiveButton("保存摘录") { _,_ ->
                val from=minOf(text.selectionStart,text.selectionEnd).coerceAtLeast(0)
                val to=maxOf(text.selectionStart,text.selectionEnd).coerceAtMost(text.length())
                if(to>from) add(ci,start+from,text.text.substring(from,to)) else add(ci,start,text.text.toString())
            }.show()
    }
    private fun edit(mark: ReaderBookmark, done: (() -> Unit)? = null) {
        val h=handle() ?: return; val t=theme()
        val body=LinearLayout(ctx).apply { orientation=LinearLayout.VERTICAL; setPadding(20.dp(ctx),10.dp(ctx),20.dp(ctx),10.dp(ctx)) }
        body.addView(TextView(ctx).apply { text=mark.quote.ifEmpty { "阅读位置" }; textSize=15f; setTextColor(t.fg); maxLines=8; setTextIsSelectable(true) })
        val note=EditText(ctx).apply { hint="想法（可留空）"; setText(mark.note); setTextColor(t.fg); setHintTextColor(t.fgSub); minLines=2; maxLines=5; gravity=Gravity.TOP; filters=arrayOf(InputFilter.LengthFilter(1000)); contentDescription="书签想法" }
        body.addView(note)
        val dialog=AlertDialog.Builder(ctx).setTitle("书签").setView(ScrollView(ctx).apply { setBackgroundColor(t.bg); addView(body) })
            .setNegativeButton("取消",null).setPositiveButton("保存",null).create()
        dialog.setOnShowListener { dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            runCatching { prefs.saveBookmark(h.meta.id,mark.copy(note=note.text.toString())) }.onSuccess { dialog.dismiss(); done?.invoke(); toast("书签已保存") }.onFailure { toast(it.message ?: "保存失败") }
        } }
        dialog.show()
    }
    fun show() {
        val h=handle() ?: return
        val t=theme()
        val list=RecyclerView(ctx).apply { layoutManager=LinearLayoutManager(ctx); setBackgroundColor(t.bg) }
        val dialog=AlertDialog.Builder(ctx).setTitle("书签与摘录").setView(list)
            .setNegativeButton("关闭",null).setPositiveButton("添加书签") { _,_ -> add() }.create()
        fun render() {
            val marks=prefs.bookmarks(h.meta.id)
            list.adapter=object: RecyclerView.Adapter<MarkHolder>() {
                override fun getItemCount()=marks.size.coerceAtLeast(1)
                override fun onCreateViewHolder(parent: ViewGroup,type: Int)=MarkHolder(LinearLayout(ctx).apply { orientation=LinearLayout.VERTICAL; setPadding(20.dp(ctx),12.dp(ctx),20.dp(ctx),12.dp(ctx)); layoutParams=RecyclerView.LayoutParams(-1,-2) })
                override fun onBindViewHolder(holder: MarkHolder,pos: Int) {
                    val row=holder.row; row.removeAllViews()
                    if(marks.isEmpty()) { row.addView(TextView(ctx).apply { text=if(canSave(h)) "暂无书签" else "加入书架后可保存书签"; setTextColor(t.fgSub) }); return }
                    val mark=marks[pos]
                    val text=TextView(ctx).apply { this.text=mark.title+"\n\n"+mark.quote+if(mark.note.isNotBlank()) "\n\n"+mark.note else ""; textSize=14f; maxLines=9; setTextColor(t.fg); setOnClickListener { dialog.dismiss(); jump(mark) } }
                    row.addView(text)
                    val actions=LinearLayout(ctx).apply { gravity=Gravity.END }
                    actions.addView(Button(ctx).apply { this.text="编辑"; setOnClickListener { edit(mark) { render() } } })
                    actions.addView(Button(ctx).apply { this.text="删除"; setOnClickListener { runCatching { prefs.removeBookmark(h.meta.id,mark.id) }.onSuccess { render() }.onFailure { toast(it.message.orEmpty()) } } })
                    row.addView(actions)
                }
            }
        }
        render(); dialog.show()
        list.layoutParams=list.layoutParams.apply { height=(ctx.resources.displayMetrics.heightPixels*.52f).toInt() }
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).isEnabled=canSave(h)
    }
    private class MarkHolder(val row: LinearLayout): RecyclerView.ViewHolder(row)
    private fun toast(message: String) = Toast.makeText(ctx,message,Toast.LENGTH_SHORT).show()
}
