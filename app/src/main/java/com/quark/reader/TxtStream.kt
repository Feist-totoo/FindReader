package com.quark.reader

import java.io.InputStream
import java.io.InputStreamReader
import java.nio.ByteBuffer
import java.nio.CharBuffer
import java.nio.charset.Charset

/** Bounded even for a novel exported as one line. Never ask BufferedReader for a whole line. */
internal object TxtStream {
    const val LIMIT = 24 * 1024
    private const val SAMPLE = 128 * 1024

    fun read(input: InputStream, emit: (String, Boolean) -> Unit) {
        val stream = input.buffered(SAMPLE)
        stream.mark(SAMPLE)
        val sample = ByteArray(SAMPLE)
        var size = 0
        while (size < SAMPLE) {
            val n = stream.read(sample, size, SAMPLE - size)
            if (n < 0) break
            size += n
        }
        stream.reset()
        fun bom(vararg bytes: Int) = size >= bytes.size && bytes.indices.all { sample[it] == bytes[it].toByte() }
        val (encoding, skip) = when {
            bom(0xef, 0xbb, 0xbf) -> Charsets.UTF_8 to 3
            bom(0xff, 0xfe) -> Charsets.UTF_16LE to 2
            bom(0xfe, 0xff) -> Charsets.UTF_16BE to 2
            else -> {
                // A character may straddle the sampling boundary.
                val status = Charsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(sample, 0, size),
                    CharBuffer.allocate(size), size < SAMPLE)
                (if (status.isError) Charset.forName("GB18030") else Charsets.UTF_8) to 0
            }
        }
        repeat(skip) { stream.read() }
        val reader = InputStreamReader(stream, encoding)
        val buffer = CharArray(16384)
        val line = StringBuilder()
        var cr = false
        var continuation = false
        while (true) {
            val count = reader.read(buffer)
            if (count < 0) break
            for (i in 0 until count) {
                val c = buffer[i]
                if (c == '\r' || c == '\n') {
                    if (c != '\n' || !cr) emit(line.toString(), continuation)
                    cr = c == '\r'
                    line.clear()
                    continuation = false
                } else {
                    cr = false
                    if (line.length >= LIMIT && !c.isLowSurrogate()) {
                        emit(line.toString(), continuation)
                        line.clear()
                        continuation = true
                    }
                    line.append(c)
                }
            }
        }
        if (line.isNotEmpty()) emit(line.toString(), continuation)
    }
}
