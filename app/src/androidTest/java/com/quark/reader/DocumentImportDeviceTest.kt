package com.quark.reader

import android.net.Uri
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

class DocumentImportDeviceTest {
    private val ctx get() = InstrumentationRegistry.getInstrumentation().targetContext
    private fun archive(vararg parts: Pair<String,ByteArray>): ByteArray {
        val buf = ByteArrayOutputStream()
        ZipOutputStream(buf).use { out ->
            for ((name,data) in parts) {
                out.putNextEntry(ZipEntry(name))
                out.write(data)
                out.closeEntry()
            }
        }
        return buf.toByteArray()
    }

    @Test fun mixedArchiveRoundTrip() {
        val token = "import-" + java.util.UUID.randomUUID()
        val dir = File(ctx.cacheDir,token).apply { mkdirs() }
        val doc = archive("word/document.xml" to """
            <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
            <w:body><w:p><w:r><w:t>第一章 选读</w:t></w:r></w:p>
            <w:p><w:r><w:t>孤鸿</w:t><w:t>海上来</w:t></w:r></w:p>
            <w:del><w:r><w:t>已删除文字</w:t></w:r></w:del>
            <w:tbl><w:tr><w:tc><w:p><w:r><w:t>池潢不敢顾</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
            </w:body></w:document>""".trimIndent().toByteArray())
        val file = File(dir,"books.zip").apply {
            writeBytes(archive("分享/$token.docx" to doc,
                "分享/$token-txt.txt" to "第一章 开始\n对应文字".toByteArray(),
                "分享/cover.jpg" to byteArrayOf(1,2),
                "分享/blank.pdf" to byteArrayOf()))
        }
        val latch=CountDownLatch(1)
        var result=""
        try {
            LocalBookImport.start(ctx,listOf(Uri.fromFile(file)),{}, { result=it;latch.countDown() })
            assertTrue(latch.await(130,TimeUnit.SECONDS))
            assertTrue(result,result.startsWith("已添加 2 本"))
            assertTrue(result,result.contains("blank.pdf"))
            val created=Books.listMeta(ctx).filter {it.title.startsWith(token)}
            assertEquals(2,created.size)
            val handle=Books.open(ctx,created.single {it.title==token}.id)!!
            try {
                val text=handle.chapterText(0)
                assertTrue(text.contains("孤鸿海上来"))
                assertTrue(text.contains("池潢不敢顾"))
                assertFalse(text.contains("已删除文字"))
            }finally{handle.close()}
        }finally{
            Books.listMeta(ctx).filter {it.title.startsWith(token)}.forEach{Books.removeMeta(ctx,it.id)}
            dir.deleteRecursively()
        }
    }

    @Test fun exampleThemeParses() {
        val source=InstrumentationRegistry.getInstrumentation().context.assets.open("jade/theme.json")
            .bufferedReader().use{ it.readText() }
        val shelf=CustomThemeManager.parseShelfSpecFromJson("sample",source)
        val reader=CustomThemeManager.parseThemeSpecFromJson("sample",source)
        assertEquals("grid",shelf.layoutMode)
        assertEquals("青简",shelf.name)
        assertEquals("青简",reader.name)
        assertEquals(0xff21302b.toInt(),reader.fg)
    }
}
