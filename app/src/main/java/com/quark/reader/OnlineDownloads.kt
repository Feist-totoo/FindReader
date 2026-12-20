package com.quark.reader

import android.content.Context
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/** Application-owned jobs; process death leaves an atomic, manually resumable checkpoint. */
object OnlineDownloads {
    private class Job { @Volatile var cancelled = false }
    private val jobs = ConcurrentHashMap<String, Job>()
    private val executor = Executors.newFixedThreadPool(2)
    fun running(id: String) = jobs.containsKey(id)
    fun cancel(id: String) { jobs[id]?.cancelled = true }
    fun state(ctx: Context, id: String): DownloadCheckpoint {
        val saved = OnlineBooks.downloadState(ctx,id)
        return if(saved.state == "running" && !running(id)) saved.copy(state="paused",message="上次下载已中断，可继续") else saved
    }
    fun start(context: Context,id: String): Boolean {
        val ctx=context.applicationContext
        require(OnlineBooks.isAdded(ctx,id)) { "请先加入书架" }
        val entry=OnlineBooks.get(ctx,id) ?: error("书籍信息已失效")
        val job=Job()
        if(jobs.putIfAbsent(id,job)!=null) return false
        val epoch=OnlineBooks.generation(id)
        executor.execute {
            var checkpoint=OnlineBooks.downloadState(ctx,id)
            val urls=entry.chapters.map { it.url }.distinct()
            try {
                // Also discover newly appended chapters after a previously completed task.
                val todo=checkpoint.remaining(urls)
                checkpoint=checkpoint.copy(state="running",nextUrl=todo.firstOrNull().orEmpty(),message="")
                OnlineBooks.saveDownload(ctx,id,epoch,checkpoint)
                var processed=0
                for(url in todo) {
                    if(job.cancelled || processed>=2000) break
                    val current=OnlineBooks.get(ctx,id) ?: error("书籍已移除")
                    val ci=current.chapters.indexOfFirst { it.url==url }
                    require(ci>=0) { "目录有变化，请刷新后继续下载" }
                    OnlineBooks.load(ctx,id,ci,epoch)
                    checkpoint=checkpoint.advance(url,urls)
                    OnlineBooks.saveDownload(ctx,id,epoch,checkpoint)
                    processed++
                    if(checkpoint.nextUrl.isNotEmpty() && !job.cancelled) Thread.sleep(700)
                }
                checkpoint=checkpoint.copy(state=when { checkpoint.nextUrl.isEmpty() -> "done"; job.cancelled -> "paused"; else -> "limited" })
                OnlineBooks.saveDownload(ctx,id,epoch,checkpoint)
            } catch(e: Exception) {
                runCatching { OnlineBooks.saveDownload(ctx,id,epoch,checkpoint.copy(state="error",message=e.message ?: "下载失败")) }
            } finally { jobs.remove(id,job) }
        }
        return true
    }
}
