package com.quark.reader

import android.app.Dialog
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.GestureDetector
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.widget.FrameLayout
import android.widget.TextView
import java.io.File
import kotlin.math.max
import kotlin.math.min

internal class PictureDialog(context: Context, private val file: File, private val picture: EpubPicture) :
    Dialog(context, android.R.style.Theme_Material_NoActionBar) {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val frame = FrameLayout(context).apply { setBackgroundColor(Color.BLACK) }
        frame.addView(ZoomImage(context), FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        val close = TextView(context).apply {
            text = "×"
            textSize = 29f
            gravity = Gravity.CENTER
            contentDescription = "关闭大图"
            setTextColor(Color.WHITE)
            background = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(0x99000000.toInt()) }
            setOnClickListener { dismiss() }
        }
        frame.addView(close, FrameLayout.LayoutParams(48.dp(context), 48.dp(context), Gravity.END or Gravity.TOP)
            .apply { topMargin = 8.dp(context); marginEnd = 8.dp(context) })
        setContentView(frame)
        window?.apply {
            setLayout(MATCH_PARENT, MATCH_PARENT)
            statusBarColor = Color.BLACK
            navigationBarColor = Color.BLACK
        }
    }

    private inner class ZoomImage(ctx: Context) : View(ctx) {
        private val paint = Paint(Paint.FILTER_BITMAP_FLAG).apply {
            color = Color.WHITE
            textSize = 16f.dp(ctx)
            textAlign = Paint.Align.CENTER
        }
        private var zoom = 1f
        private var dx = 0f
        private var dy = 0f
        private val fit get() = min(width.toFloat() / picture.width, height.toFloat() / picture.height)
        private val maxZoom get() = max(6f, max(width / (picture.width * fit), height / (picture.height * fit)) * 2).coerceAtMost(64f)
        private fun constrain() {
            val edgeX = max(0f, (picture.width * fit * zoom - width) * .5f)
            val edgeY = max(0f, (picture.height * fit * zoom - height) * .5f)
            dx = dx.coerceIn(-edgeX, edgeX)
            dy = dy.coerceIn(-edgeY, edgeY)
            invalidate()
        }
        private fun zoomAt(value: Float, x: Float, y: Float) {
            val next = value.coerceIn(1f, maxZoom)
            dx += (x - width / 2f - dx) * (1f - next / zoom)
            dy += (y - height / 2f - dy) * (1f - next / zoom)
            zoom = next
            constrain()
        }
        private var distance = 0f
        private var focusX = 0f
        private var focusY = 0f
        private val gesture = GestureDetector(ctx, object : GestureDetector.SimpleOnGestureListener() {
            override fun onDown(e: MotionEvent) = true
            override fun onDoubleTap(e: MotionEvent): Boolean {
                zoomAt(if (zoom > 1.01f) 1f else max(2.5f, maxZoom / 2), e.x, e.y)
                return true
            }
            override fun onSingleTapConfirmed(e: MotionEvent): Boolean { dismiss(); return true }
            override fun onScroll(e1: MotionEvent?, e2: MotionEvent, distanceX: Float, distanceY: Float): Boolean {
                if (distance == 0f && e2.pointerCount == 1) {
                    dx -= distanceX
                    dy -= distanceY
                    constrain()
                }
                return true
            }
        })

        override fun onTouchEvent(event: MotionEvent): Boolean {
            if (event.pointerCount == 2 && event.actionMasked != MotionEvent.ACTION_POINTER_UP &&
                event.actionMasked != MotionEvent.ACTION_CANCEL) {
                val x = (event.x + event.getX(1)) / 2
                val y = (event.y + event.getY(1)) / 2
                val span = kotlin.math.hypot(event.x - event.getX(1), event.y - event.getY(1))
                if (distance > 1f && span > 1f) {
                    dx += x - focusX
                    dy += y - focusY
                    zoomAt(zoom * span / distance, x, y)
                }
                distance = span
                focusX = x
                focusY = y
            } else distance = 0f
            gesture.onTouchEvent(event)
            return true
        }
        override fun onDraw(canvas: Canvas) {
            val w = picture.width * fit * zoom
            val h = picture.height * fit * zoom
            val x = (width - w) / 2 + dx
            val y = (height - h) / 2 + dy
            val sample = PictureLoader.sample(picture, max(1, width * 2), max(1, height * 2), zoom = true)
            var message = "加载中…"
            PictureLoader.load(file, sample, this) { bitmap ->
                if (bitmap == null) message = "插图无法解码"
                else {
                    canvas.drawBitmap(bitmap, null, RectF(x, y, x + w, y + h), paint)
                    message = ""
                }
            }
            if (message.isNotEmpty()) canvas.drawText(message, width / 2f, height / 2f, paint)
        }
    }
}
