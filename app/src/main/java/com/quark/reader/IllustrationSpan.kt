package com.quark.reader

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.os.Handler
import android.os.Looper
import android.text.Layout
import android.text.Spanned
import android.text.style.ReplacementSpan
import android.util.LruCache
import android.view.View
import java.io.File
import java.lang.ref.WeakReference
import java.util.concurrent.Executors
import kotlin.math.min
import kotlin.math.roundToInt

/** Bitmaps are transient. Geometry and text indices never depend on decode timing. */
internal object PictureLoader {
    private val worker = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private val cache = object : LruCache<String, Bitmap>(
        min(Runtime.getRuntime().maxMemory() / 6, 36L * 1024 * 1024).toInt()
    ) {
        override fun sizeOf(key: String, value: Bitmap) = value.allocationByteCount
    }
    private val waiting = mutableMapOf<String, MutableSet<WeakReference<View>>>()
    private val failed = mutableSetOf<String>()

    fun sample(pic: EpubPicture, w: Int, h: Int, zoom: Boolean = false): Int {
        val limit = min(if (zoom) 8_000_000L else 3_000_000L, cache.maxSize().toLong() / 8)
        var factor = 1
        while (pic.width / (factor * 2) >= w && pic.height / (factor * 2) >= h ||
            (pic.width.toLong() * pic.height / factor / factor > limit) ||
            maxOf(pic.width, pic.height) / factor > 4096) factor *= 2
        return factor
    }

    fun load(file: File, sample: Int, target: View, ready: (Bitmap?) -> Unit) {
        val key = "$file@$sample"
        cache.get(key)?.let { ready(it); return }
        if (key in failed) { ready(null); return }
        val queue = waiting[key]
        if (queue != null) {
            if (queue.none { it.get() === target }) queue.add(WeakReference(target))
            return
        }
        waiting[key] = mutableSetOf(WeakReference(target))
        worker.execute {
            val bitmap = try {
                BitmapFactory.decodeFile(file.path, BitmapFactory.Options().apply { inSampleSize = sample })
            } catch (_: OutOfMemoryError) { null } catch (_: Exception) { null }
            main.post {
                if (bitmap != null) cache.put(key, bitmap) else failed.add(key)
                waiting.remove(key)?.forEach { it.get()?.invalidate() }
            }
        }
    }
}

internal class IllustrationSpan private constructor(
    private val host: View, private val file: File, private val pic: EpubPicture,
    private val width: Int, maxHeight: Int, fullPage: Boolean
) : ReplacementSpan() {
    private val scale = min(width.toFloat() / pic.width, maxHeight.toFloat() / pic.height)
    private val w = (pic.width * scale).roundToInt().coerceAtLeast(1)
    private val h = (pic.height * scale).roundToInt().coerceAtLeast(1)
    private val slot = if (fullPage) maxHeight else h
    private val dx = (width - w) / 2
    private val dy = (slot - h) / 2
    private val sample = PictureLoader.sample(pic, w, h)

    override fun getSize(paint: Paint, text: CharSequence, start: Int, end: Int, fm: Paint.FontMetricsInt?): Int {
        if (pic.note) return paint.textSize.roundToInt().coerceAtLeast(1)
        fm?.apply {
            descent = min(paint.fontMetricsInt.descent, slot)
            bottom = descent
            ascent = descent - slot
            top = ascent
        }
        return width
    }

    override fun draw(canvas: Canvas, text: CharSequence, start: Int, end: Int, x: Float,
                      top: Int, y: Int, bottom: Int, paint: Paint) {
        val left = x.toInt() + dx
        val size = paint.textSize.roundToInt()
        val rect = if (pic.note) Rect(left,y-size,left+size,y) else Rect(left, top + dy, left + w, top + dy + h)
        // TextView's hardware display list may include a whole chapter outside the scroll viewport.
        if (host is android.widget.TextView) {
            val visible = Rect()
            if (!host.getLocalVisibleRect(visible) || !Rect.intersects(visible, rect)) return
        }
        val brush = Paint(Paint.FILTER_BITMAP_FLAG)
        brush.color = (paint.color and 0xffffff) or 0x10000000
        canvas.drawRect(rect, brush)
        brush.alpha = 255
        PictureLoader.load(file, sample, host) { bitmap ->
            if (bitmap != null) canvas.drawBitmap(bitmap, null, rect, brush)
            else {
                brush.textAlign = Paint.Align.CENTER
                brush.textSize = 14f.dp(host.context)
                canvas.drawText("插图无法解码", rect.exactCenterX(), rect.exactCenterY(), brush)
            }
        }
    }

    companion object {
        fun attach(view: View, handle: Books.Handle, ci: Int, formatted: ChapterTextFormatter.FormattedChapter,
                   width: Int, height: Int, fullPage: Boolean) {
            val pictures = handle.chapters[ci].pictures
            if (pictures.isEmpty()) return
            val text = formatted.text
            var from = formatted.bodyFormattedStart
            for (pic in pictures) {
                val i = text.indexOf('\uFFFC', from)
                if (i < 0) break
                val file = File(Books.illustrations(view.context, handle.meta.storageId), "${pic.number}.img")
                text.setSpan(IllustrationSpan(view, file, pic, if (pic.note) 48 else width.coerceAtLeast(1), height.coerceAtLeast(1), fullPage),
                    i, i + 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                from = i + 1
            }
        }

        fun openAt(layout: Layout, x: Float, y: Float): Boolean {
            if (y < 0 || y >= layout.height) return false
            val text = layout.text as? Spanned ?: return false
            val line = layout.getLineForVertical(y.toInt())
            val span = text.getSpans(layout.getLineStart(line), layout.getLineEnd(line), IllustrationSpan::class.java)
                .firstOrNull() ?: return false
            if (span.pic.note) {
                val left = layout.getPrimaryHorizontal(text.getSpanStart(span))
                if (x < left || x >= left + layout.paint.textSize) return false
            } else {
                val top = layout.getLineTop(line) + span.dy
                if (x < span.dx || x >= span.dx + span.w || y < top || y >= top + span.h) return false
            }
            PictureDialog(span.host.context, span.file, span.pic).show()
            return true
        }
    }
}
