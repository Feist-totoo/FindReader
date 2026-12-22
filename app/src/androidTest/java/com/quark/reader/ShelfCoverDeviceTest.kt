package com.quark.reader

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.util.UUID

class ShelfCoverDeviceTest {
    @Test fun updateIsBoundedAndKeepsLastGoodCover() {
        val ctx = InstrumentationRegistry.getInstrumentation().targetContext
        val id = UUID.randomUUID().toString()
        val image = File.createTempFile("cover-test", ".png", ctx.cacheDir)
        val dest = ShelfCover.file(ctx, id)
        try {
            Books.upsertMeta(ctx, Books.Meta(id, "封面测试", "", "", "txt", 0, 0, false, 0L))
            val src = Bitmap.createBitmap(2400, 1200, Bitmap.Config.ARGB_8888)
            image.outputStream().use { assertTrue(src.compress(Bitmap.CompressFormat.PNG, 100, it)) }
            src.recycle()
            ShelfCover.change(ctx, id, Uri.fromFile(image))
            val saved = BitmapFactory.decodeFile(dest.path)
            assertTrue(saved.width in 1..1200)
            assertEquals(saved.width, saved.height * 2)
            assertEquals(android.graphics.Color.WHITE, saved.getPixel(0,0))
            saved.recycle()
            val good = dest.readBytes()
            image.writeText("invalid")
            assertTrue(runCatching { ShelfCover.change(ctx, id, Uri.fromFile(image)) }.isFailure)
            assertArrayEquals(good, dest.readBytes())
            ShelfCover.change(ctx, id, null)
            assertFalse(dest.exists())
        } finally {
            image.delete()
            Books.removeMeta(ctx, id)
        }
    }
}
