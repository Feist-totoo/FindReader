package com.quark.reader

import java.io.InputStream
import java.nio.file.Files
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class TxtStreamTest {
    @Test fun giantUnbrokenLineUsesBoundedChunks() {
        val dir = Files.createTempDirectory("txt-stream").toFile()
        val total = 128 * 1024 * 1024
        val source = object : InputStream() {
            var left = total
            override fun read() = error("unbuffered")
            override fun read(b: ByteArray, off: Int, len: Int): Int {
                require(len <= 131072)
                if (left == 0) return -1
                val n = minOf(left, len)
                b.fill(65, off, off+n)
                left -= n
                return n
            }
        }
        try {
            val body = dir.resolve("body")
            val index = dir.resolve("index")
            Books.parseAndWriteNormalizedTxt(source, body, index, "长篇")
            assertEquals(total.toLong(), body.length())
            val arr = JSONObject(index.readText()).getJSONArray("chapters")
            var offset = 0L
            for (i in 0 until arr.length()) {
                val entry = arr.getJSONObject(i)
                assertEquals(offset, entry.getLong("o"))
                assertTrue(entry.getInt("l") in 1..TxtStream.LIMIT)
                offset += entry.getInt("l")
            }
            assertEquals(body.length(), offset)
        } finally { dir.deleteRecursively() }
    }
    @Test fun encodingsAndSurrogatePairs() {
        val s = "书名：山海\r\n作者：甲\r第一章 星图\n" + "山".repeat(TxtStream.LIMIT-1) + "🌙尾"
        for (name in listOf("UTF-8","UTF-16LE","UTF-16BE","GB18030")) {
            val text = if (name == "GB18030") s else "\uFEFF$s"
            val lines = mutableListOf<String>()
            TxtStream.read(text.byteInputStream(charset(name))) { line, _ -> lines.add(line) }
            assertEquals(s.replace("\n","").replace("\r",""), lines.joinToString(""))
            assertTrue(lines.none { it.lastOrNull()?.isHighSurrogate() == true })
        }
    }
}
