package com.quark.reader

import android.Manifest
import android.content.ContentUris
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.DocumentsContract
import android.provider.MediaStore
import java.io.File
import java.util.ArrayDeque

/** Read file metadata only. No app data directories, remote fetch or background service. */
internal object BookDiscovery {
    data class Item(val uri:Uri,val name:String,val dir:String,val size:Long,val date:Long)
    data class Result(val files:List<Item>,val limited:Boolean)
    private val dirs=listOf("Download","Documents","Books","Ebooks","小说","书籍","电子书",
        "Tencent/QQfile_recv","Tencent/MicroMsg/Download","BaiduNetdisk","Quark/Download")
    fun accepts(s:String) = !s.startsWith('.') && !s.startsWith("~$") && s.substringAfterLast('.', "").lowercase() in setOf("txt","epub")
    fun access(ctx:Context) = if(Build.VERSION.SDK_INT>=30) Environment.isExternalStorageManager()
        else ctx.checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE)==PackageManager.PERMISSION_GRANTED
    fun scan(ctx:Context,tree:Uri?,cancel:()->Boolean):Result {
        val result=linkedMapOf<String,Item>()
        val visited=hashSetOf<String>()
        var limited=false
        fun collect(item:Item) {
            if(accepts(item.name)&&item.size!=0L)result.putIfAbsent(item.uri.toString(),item)
        }
        fun stop()=cancel()||result.size>=3000||visited.size>=600
        fun local(root:File) {
            if(!root.isDirectory)return
            val queue=ArrayDeque<Pair<File,Int>>()
            queue.add(root.canonicalFile to 0)
            while(queue.isNotEmpty()&&!stop()){
                val (f,depth)=queue.removeFirst()
                if(!visited.add(f.canonicalPath))continue
                val children=f.listFiles()
                if(children==null){limited=true;continue}
                for(child in children){
                    if(stop())break
                    if (child.isHidden) continue
                    val mode=runCatching { android.system.Os.lstat(child.path).st_mode }.getOrNull() ?: continue
                    if(android.system.OsConstants.S_ISLNK(mode))continue
                    if(child.isDirectory) {
                        if(depth<7&&child.name!="Android"&&queue.size<1200)queue.add(child to depth+1)
                        else limited=true
                    } else if(accepts(child.name))collect(Item(Uri.fromFile(child),child.name,f.name,child.length(),child.lastModified()))
                }
            }
        }
        if(tree!=null) {
            val queue=ArrayDeque<Pair<String,String>>()
            queue.add(DocumentsContract.getTreeDocumentId(tree) to "所选目录")
            while(queue.isNotEmpty()&&!stop()){
                val (dir,parent)=queue.removeFirst()
                if(!visited.add(dir))continue
                val children=DocumentsContract.buildChildDocumentsUriUsingTree(tree,dir)
                ctx.contentResolver.query(children,arrayOf("document_id","_display_name","mime_type","_size","last_modified"),null,null,null)?.use { c ->
                    while(!stop()&&c.moveToNext()){
                        val id=c.getString(0)?:continue
                        val name=c.getString(1)?:continue
                        if(name.startsWith('.'))continue
                        if(c.getString(2)==DocumentsContract.Document.MIME_TYPE_DIR){
                            if(queue.size<1200)queue.add(id to name)else limited=true
                        } else if(accepts(name))collect(Item(DocumentsContract.buildDocumentUriUsingTree(tree,id),name,parent,
                            if(c.isNull(3))-1 else c.getLong(3),c.getLong(4)))
                    }
                }
            }
        } else if(access(ctx)) {
            @Suppress("DEPRECATION") val root=Environment.getExternalStorageDirectory()
            val volumes = ctx.getExternalFilesDirs(null).filterNotNull()
                .mapNotNull { it.absolutePath.substringBefore("/Android/data/", "").takeIf(String::isNotEmpty) }
            for(storage in (listOf(root.absolutePath)+volumes).distinct()) {
                for(dir in dirs) if(!stop()) {
                    try { local(File(storage,dir)) } catch(_:java.io.IOException) { limited=true }
                    catch(_:SecurityException) { limited=true }
                }
            }
        } else {
            // Scoped storage exposes only rows the caller may see. Verify read access on import.
            val base=MediaStore.Files.getContentUri("external")
            val cols=mutableListOf("_id","_display_name","_size","date_modified")
            if(Build.VERSION.SDK_INT>=29)cols.add("relative_path")
            ctx.contentResolver.query(base,cols.toTypedArray(),
                "(_display_name LIKE ? OR _display_name LIKE ?) AND _size>0",arrayOf("%.txt","%.epub"),"date_modified DESC")?.use { c ->
                while(!stop()&&c.moveToNext()){
                    val path=if(c.columnCount>4)c.getString(4).orEmpty().trimEnd('/') else "共享存储"
                    if(c.columnCount>4&&dirs.none{path.equals(it,true)||path.startsWith("$it/",true)})continue
                    collect(Item(ContentUris.withAppendedId(base,c.getLong(0)),c.getString(1)?:continue,path.substringAfterLast('/'),c.getLong(2),c.getLong(3)*1000))
                }
            }
        }
        return Result(result.values.sortedWith(compareByDescending<Item>{it.date}.thenBy{it.name}),limited||stop())
    }
}
