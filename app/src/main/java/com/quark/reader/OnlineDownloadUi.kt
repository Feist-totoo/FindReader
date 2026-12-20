package com.quark.reader

import android.app.Activity
import android.os.Handler
import android.os.Looper
import android.widget.Toast
import androidx.appcompat.app.AlertDialog

object OnlineDownloadUi {
    fun show(activity: Activity,id: String,changed: () -> Unit = {}) {
        runCatching { OnlineDownloads.start(activity,id) }.onFailure {
            Toast.makeText(activity,it.message,Toast.LENGTH_LONG).show(); return
        }
        val handler=Handler(Looper.getMainLooper())
        val dialog=AlertDialog.Builder(activity).setTitle("下载章节").setMessage("准备下载…")
            .setNegativeButton("暂停",null)
            .setPositiveButton("后台下载",null).create()
        val tick=object: Runnable {
            override fun run() {
                if(activity.isFinishing || activity.isDestroyed) { dialog.dismiss(); return }
                val state=OnlineDownloads.state(activity,id)
                val urls=OnlineBooks.get(activity,id)?.chapters?.map { it.url }?.toSet().orEmpty()
                val count=state.completed.count { it in urls }
                dialog.setMessage("$count / ${urls.size} 章" + if(state.message.isNotBlank()) "\n${state.message}" else "")
                if(!OnlineDownloads.running(id)) {
                    dialog.dismiss(); changed()
                    val label=when(state.state) { "done" -> "下载完成"; "paused" -> "已暂停，可继续"; "limited" -> "已达单次上限，可继续"; else -> "下载中断，可继续" }
                    Toast.makeText(activity,label+if(state.message.isBlank()) "" else "\n${state.message}",Toast.LENGTH_LONG).show()
                } else handler.postDelayed(this,600)
            }
        }
        dialog.setOnDismissListener { handler.removeCallbacksAndMessages(null); if(!activity.isDestroyed && !activity.isFinishing) changed() }
        dialog.show()
        dialog.getButton(AlertDialog.BUTTON_NEGATIVE).setOnClickListener {
            OnlineDownloads.cancel(id)
            dialog.getButton(AlertDialog.BUTTON_NEGATIVE).apply { isEnabled=false; text="正在暂停…" }
        }
        handler.post(tick)
    }
    fun label(activity: Activity,id: String): String {
        if(OnlineDownloads.running(id)) return "下载中"
        val state=OnlineDownloads.state(activity,id)
        return if(state.nextUrl.isNotEmpty() || state.state=="error") "继续下载" else "下载全书"
    }
}
