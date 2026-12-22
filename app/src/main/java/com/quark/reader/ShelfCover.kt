package com.quark.reader

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import java.io.File
import java.util.concurrent.Executors
import kotlin.math.roundToInt

/** Keep the original file private to its owner. Only publish a decoded, bounded copy. */
internal object ShelfCover {
    val worker = Executors.newSingleThreadExecutor()
    fun file(ctx: Context, id: String) = File(Books.dirCovers(ctx), "$id.img")

    private fun decode(file: File): Bitmap {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.path, bounds)
        val longest = maxOf(bounds.outWidth, bounds.outHeight)
        require(minOf(bounds.outWidth, bounds.outHeight) > 0 && longest <= 65536)
        if (Build.VERSION.SDK_INT >= 28) {
            return ImageDecoder.decodeBitmap(ImageDecoder.createSource(file)) { decoder, info, _ ->
                decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                val w = info.size.width
                val h = info.size.height
                val k = minOf(1.0, 900.0 / maxOf(w, h))
                decoder.setTargetSize((w*k).roundToInt().coerceAtLeast(1), (h*k).roundToInt().coerceAtLeast(1))
            }
        }
        bounds.inJustDecodeBounds = false
        bounds.inSampleSize = 1
        while (longest / bounds.inSampleSize > 1200) bounds.inSampleSize *= 2
        val bitmap = BitmapFactory.decodeFile(file.path, bounds) ?: error("无法读取图片")
        val orientation = runCatching {
            ExifInterface(file.path).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1)
        }.getOrDefault(1)
        val matrix = Matrix().apply {
            when (orientation) {
                2 -> setScale(-1f,1f)
                3 -> setRotate(180f)
                4 -> setScale(1f,-1f)
                5 -> { setRotate(90f); postScale(-1f,1f) }
                6 -> setRotate(90f)
                7 -> { setRotate(-90f); postScale(-1f,1f) }
                8 -> setRotate(-90f)
            }
        }
        return Bitmap.createBitmap(bitmap,0,0,bitmap.width,bitmap.height,matrix,true).also {
            if (it !== bitmap) bitmap.recycle()
        }
    }

    fun change(ctx: Context, id: String, uri: Uri?) {
        val dest = file(ctx,id)
        if (uri == null) {
            check(!dest.exists() || dest.delete())
            return
        }
        val raw = File.createTempFile("art-", ".part", ctx.cacheDir)
        try {
            ctx.contentResolver.openInputStream(uri)!!.use { input ->
                raw.outputStream().use { out ->
                    val buf = ByteArray(65536)
                    var size = 0L
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        size += n
                        require(size <= 48L * 1024 * 1024)
                        out.write(buf,0,n)
                    }
                }
            }
            val pending = File.createTempFile("upload-", ".part", dest.parentFile)
            try {
                val bitmap = decode(raw)
                try {
                    val rgb = if (bitmap.hasAlpha()) {
                        Bitmap.createBitmap(bitmap.width, bitmap.height, Bitmap.Config.ARGB_8888).also {
                            val canvas = android.graphics.Canvas(it)
                            canvas.drawColor(Color.WHITE)
                            canvas.drawBitmap(bitmap,0f,0f,null)
                        }
                    } else bitmap
                    try {
                        pending.outputStream().use { check(rgb.compress(Bitmap.CompressFormat.JPEG, 92, it)) }
                    } finally {
                        if (rgb !== bitmap) rgb.recycle()
                    }
                } finally {
                    bitmap.recycle()
                }
                synchronized(Books) {
                    check(Books.listMeta(ctx).any { it.id == id })
                    check(pending.renameTo(dest))
                }
            } finally {
                pending.delete()
            }
        } finally {
            raw.delete()
        }
    }
}