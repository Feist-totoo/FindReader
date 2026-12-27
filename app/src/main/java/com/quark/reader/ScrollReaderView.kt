package com.quark.reader

import android.content.Context
import android.graphics.Typeface
import android.util.AttributeSet
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.view.doOnPreDraw
import kotlin.math.max
import kotlin.math.min

/**
 * 连续滚动阅读视图：
 * - 章节无缝衔接，动态前后增删章节块
 * - 支持以画面最上面三行作为基准捕获与恢复 `ReadingAnchor`（在字号/行间距/段间距/背景/翻页模式切换时保持顶部三行内容不变）
 * - 支持段间距 (`paraSp`)、章节主/副标题加粗加大、按章节精确跳转、正文关键词查找定位与高亮
 */
class ScrollReaderView @JvmOverloads constructor(ctx: Context, attrs: AttributeSet? = null) : FrameLayout(ctx, attrs) {
    class Style(
        var fontSizePx: Float,
        var lineSp: Float,
        var paraSp: Float,
        var marginXPx: Int,
        var theme: ThemeSpec,
        var typeface: Typeface? = null
    )

    var style: Style = Style(19f.dp(ctx), 2.02f, 0.9f, 24.dp(ctx), ThemeSpec.builtIn()["day"]!!)
    var handle: Books.Handle? = null
    var onVisibleChapter: ((Int) -> Unit)? = null
    var onScrollRatio: ((Int, Float) -> Unit)? = null
    var onTapCenter: (() -> Unit)? = null
    var tapSideEnabled = false
    var onSideTap: ((Boolean) -> Unit)? = null
    var onBookmarkPick: ((Int, Int) -> Unit)? = null

    private val scrollView = ScrollView(ctx)
    private val container = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
    private var range = 0..0
    private var positioning = false
    private data class Position(val anchor: ReadingAnchor, val ratio: Float? = null)
    private var pendingPosition: Position? = null
    private var unloadedPosition: Position? = null
    private var positionScheduled = false
    private var adjustingRange = false
    private var rangeAnchor: ReadingAnchor? = null

    private var highlightChapter = -1
    private var highlightRange: IntRange? = null

    private class ChapterHolder(
        val block: LinearLayout,
        val bodyView: TextView,
        val formatted: ChapterTextFormatter.FormattedChapter
    )
    private val holders = HashMap<Int, ChapterHolder>()

    init {
        scrollView.addView(container, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        addView(scrollView, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        container.setPadding(0, 0, 0, 34.dp(ctx))
        scrollView.overScrollMode = ScrollView.OVER_SCROLL_NEVER
        scrollView.isVerticalScrollBarEnabled = false
        scrollView.viewTreeObserver.addOnScrollChangedListener {
            for ((ci, holder) in holders) {
                if (handle?.chapters?.getOrNull(ci)?.pictures?.isNotEmpty() == true &&
                    holder.block.bottom > scrollView.scrollY && holder.block.top < scrollView.scrollY + height)
                    holder.bodyView.invalidate()
            }
            if (positioning || pendingPosition != null || adjustingRange) return@addOnScrollChangedListener
            if (unloadedPosition?.anchor?.chapterIndex != visibleChapter()) unloadedPosition = null
            ensureRange()
            updateVisible()
        }
    }

    private val gestureDetector = GestureDetector(context, object : GestureDetector.SimpleOnGestureListener() {
        override fun onDown(e: MotionEvent): Boolean = true
        override fun onSingleTapUp(e: MotionEvent): Boolean {
            val location = IntArray(2)
            for (holder in holders.values) {
                val body = holder.bodyView
                body.getLocationOnScreen(location)
                val y = e.rawY - location[1]
                if (y >= 0 && y < body.height &&
                    IllustrationSpan.openAt(body.layout ?: continue, e.rawX - location[0], y)) return true
            }
            val w = width
            if (tapSideEnabled && e.x < w * 0.30f) onSideTap?.invoke(false)
            else if (tapSideEnabled && e.x > w * 0.70f) onSideTap?.invoke(true)
            else onTapCenter?.invoke()
            return true
        }
        override fun onLongPress(e: MotionEvent) {
            for((ci,holder) in holders) {
                val location=IntArray(2); holder.bodyView.getLocationOnScreen(location)
                val y=e.rawY-location[1]; val x=e.rawX-location[0]
                val layout=holder.bodyView.layout ?: continue
                if(y>=0 && y<holder.bodyView.height && x>=0 && x<holder.bodyView.width) {
                    val line=layout.getLineForVertical(y.toInt())
                    val offset=holder.formatted.toRawOffset(layout.getOffsetForHorizontal(line,x))
                    onBookmarkPick?.invoke(ci,offset); return
                }
            }
            val anchor=captureAnchor()
            onBookmarkPick?.invoke(anchor.chapterIndex,anchor.primaryCharOffset)
        }
    })

    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        gestureDetector.onTouchEvent(ev)
        return super.dispatchTouchEvent(ev)
    }

    fun setTapHandler() {
        // 手势在 dispatchTouchEvent 统一分发，保持接口兼容
    }

    private var pageWidth = 0
    private var pageHeight = 0

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val w = MeasureSpec.getSize(widthMeasureSpec)
        val h = MeasureSpec.getSize(heightMeasureSpec)
        // Rebuild before measuring children. Replacing them during onSizeChanged leaves
        // zero-height chapter blocks when the pending scroll anchor is first restored.
        if (w > 0 && h > 0 && (w != pageWidth || h != pageHeight)) {
            pageWidth = w
            pageHeight = h
            if (holders.keys.any { handle?.chapters?.getOrNull(it)?.pictures?.isNotEmpty() == true }) relayout()
        }
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
    }

    private fun buildChapterBlock(ci: Int): View {
        val h = handle ?: return View(context)
        val st = style
        val pad = st.marginXPx
        val block = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, 0, pad, 0)
            tag = ci
        }
        val baseTf = st.typeface ?: Typeface.DEFAULT
        val boldTf = Typeface.create(baseTf, Typeface.BOLD)

        val rawText = h.chapterText(ci)
        val chapter = h.chapters[ci]
        val gallery = chapter.isGallery(rawText)
        if (ci == 0 && !gallery) {
            val name = TextView(context).apply {
                text = "《${h.title}》"
                typeface = boldTf
                textSize = st.fontSizePx / resources.displayMetrics.scaledDensity * 0.95f
                setTextColor(st.theme.fgTitle)
                paint.isFakeBoldText = true
                setPadding(0, 8.dp(context), 0, 2.dp(context))
            }
            block.addView(name, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT))
            listOf("作者：${h.author}", "来源：本地书籍", "网址：${h.meta.name}").forEach {
                block.addView(TextView(context).apply {
                    text = it
                    typeface = baseTf
                    setTextColor(st.theme.fgMeta)
                    textSize = st.fontSizePx / resources.displayMetrics.scaledDensity * 0.65f
                    setLineSpacing(st.fontSizePx * 0.38f, 1f)
                })
            }
        }

        val chTitleText = chapter.displayHeading.trim()
        if (!gallery && chTitleText.isNotEmpty()) {
            val title = TextView(context).apply {
                text = chTitleText
                typeface = boldTf
                textSize = st.fontSizePx / resources.displayMetrics.scaledDensity * 1.26f
                setTextColor(st.theme.fgTitle)
                paint.isFakeBoldText = true
                setLineSpacing(st.fontSizePx * 0.45f, 1f)
                setPadding(0, 28.dp(context), 0, 14.dp(context))
            }
            block.addView(title)
        }

        val hlRange = if (ci == highlightChapter) highlightRange else null
        val formatted = ChapterTextFormatter.format(
            rawBody = rawText,
            chapterTitle = chTitleText,
            bookTitle = h.title,
            bookAuthor = h.author,
            bookName = h.meta.name,
            includeHeaderInText = false,
            withMeta = false,
            theme = st.theme,
            fontSizePx = st.fontSizePx,
            paraSp = st.paraSp,
            highlightRawRange = hlRange,
            illustrated = chapter.pictures.isNotEmpty(),
            structuredEpub = h.meta.epubDigest.isNotEmpty()
        )

        val body = TextView(context).apply {
            typeface = baseTf
            val available = (pageHeight - 34.dp(context)).coerceAtLeast(1)
            IllustrationSpan.attach(this, h, ci, formatted, pageWidth - pad * 2,
                if (gallery) available else available * 2, false)
            setText(formatted.text, TextView.BufferType.SPANNABLE)
            textSize = st.fontSizePx / resources.displayMetrics.scaledDensity
            setTextColor(st.theme.fg)
            setLineSpacing(if (gallery) 0f else st.fontSizePx * (st.lineSp - 1f), 1f)
            includeFontPadding = false
        }
        block.addView(body)
        holders[ci] = ChapterHolder(block, body, formatted)
        return block
    }

    fun captureAnchor(): ReadingAnchor {
        pendingPosition?.let { return it.anchor }
        rangeAnchor?.let { return it }
        val ci = visibleChapter()
        unloadedPosition?.takeIf { it.anchor.chapterIndex == ci }?.let { return it.anchor }
        val holder = holders[ci] ?: return ReadingAnchor(ci, 0)
        val body = holder.bodyView
        val layout = body.layout ?: return ReadingAnchor(ci, 0)
        val y = scrollView.scrollY - holder.block.top - body.top
        if (y < 0) return ReadingAnchor(ci, 0, firstLineTopOffsetPx = holder.block.top - scrollView.scrollY)

        val line = layout.getLineForVertical(y)
        val offset = holder.formatted.toRawOffset(layout.getLineStart(line))
        return ReadingAnchor(ci, offset, layout.getLineTop(line) - y, inBody = true)
    }

    // Replacement blocks have no valid coordinates until the next layout pass.
    // Only the newest request may set the scroll position in that pass.
    private fun place(position: Position) {
        pendingPosition = position
        unloadedPosition = null
        if (positionScheduled) return
        positionScheduled = true
        doOnPreDraw {
            positionScheduled = false
            val target = pendingPosition ?: return@doOnPreDraw
            val anchor = target.anchor
            val holder = holders[anchor.chapterIndex]
            if (holder != null) {
                val layout = holder.bodyView.layout
                val offset = anchor.firstLineTopOffsetPx
                val ratio = target.ratio
                val y = when {
                    ratio != null -> holder.block.top + when {
                        ratio >= 0.999f -> max(0, holder.block.height - scrollView.height + container.paddingBottom)
                        else -> (ratio * holder.block.height).toInt()
                    }
                    layout == null || (anchor.primaryCharOffset == 0 && !anchor.inBody) ->
                        holder.block.top - (offset ?: 0)
                    else -> {
                        val formatted = holder.formatted.toFormattedOffset(anchor.primaryCharOffset)
                        val line = layout.getLineForOffset(formatted)
                        val lineHeight = layout.getLineBottom(line) - layout.getLineTop(line)
                        holder.block.top + holder.bodyView.top + layout.getLineTop(line) -
                            (offset ?: 0).coerceIn(-lineHeight.coerceAtLeast(1) + 1, 0)
                    }
                }
                // Finish the old animation before placing the new viewport, so its next frame cannot pull us back.
                scrollView.fling(0)
                scrollView.computeScroll()
                scrollToY(y)
                val h = handle
                if (h?.meta?.kind == "online" && OnlineBooks.cached(context, h.meta.id, anchor.chapterIndex) == null) {
                    unloadedPosition = target
                }
            }
            pendingPosition = null
            updateVisible()
            ensureRange()
        }
        invalidate()
    }

    private fun scrollToY(y: Int) {
        positioning = true
        try {
            scrollView.scrollTo(0, y.coerceIn(0, max(0, container.height - scrollView.height)))
        } finally {
            positioning = false
        }
    }

    fun relayout(explicitAnchor: ReadingAnchor? = null) {
        val current = pendingPosition ?: unloadedPosition
        val anchor = explicitAnchor ?: captureAnchor()
        val carriedRatio = current?.takeIf { it.anchor === anchor }?.ratio
        rebuildChaptersRange(anchor.chapterIndex)
        place(Position(anchor, carriedRatio))
    }

    fun openAt(ci: Int, ratio: Float, anchor: ReadingAnchor? = null) {
        rebuildChaptersRange(ci)
        place(if (anchor == null) Position(ReadingAnchor(ci, 0), ratio) else Position(anchor))
    }

    fun refreshChapter(ci: Int) {
        val holder = holders[ci] ?: return
        val position = pendingPosition ?: unloadedPosition ?: Position(captureAnchor())
        val index = container.indexOfChild(holder.block)
        container.removeViewAt(index)
        container.addView(buildChapterBlock(ci), index)
        place(position)
    }

    private fun rebuildChaptersRange(centerCi: Int) {
        val h = handle ?: return
        if (h.chapters.isEmpty()) return
        val ci = centerCi.coerceIn(0, h.chapters.size - 1)
        positioning = true
        try {
            container.removeAllViews()
            holders.clear()
            val first = max(0, ci - 1)
            val last = min(h.chapters.size - 1, ci + 2)
            range = first..last
            for (i in first..last) {
                container.addView(buildChapterBlock(i))
            }
        } finally {
            positioning = false
        }
    }

    fun setHighlight(ci: Int, rawRange: IntRange?) {
        highlightChapter = ci
        highlightRange = rawRange
    }

    fun clearHighlight() {
        if (highlightRange != null) {
            highlightChapter = -1
            highlightRange = null
            relayout()
        }
    }

    fun ensureRange() {
        val h = handle ?: return
        if (adjustingRange || pendingPosition != null || scrollView.height <= 0 || container.childCount == 0) return
        val vh = scrollView.height
        val y = scrollView.scrollY
        val ci = visibleChapter()
        val anchorBlock = holders[ci]?.block ?: return
        val oldTop = anchorBlock.top
        val oldRange = range
        var first = range.first
        var last = range.last
        if (container.height - (y + vh) < vh * 2) last = min(h.chapters.lastIndex, last + 2)
        if (y < vh * 1.2f) first = max(0, first - 2)
        while (last - first >= 14) {
            if (ci - first >= last - ci) first++ else last--
        }
        range = first..last
        if (oldRange == range) return
        rangeAnchor = captureAnchor()

        for (removed in oldRange) {
            if (removed !in range) holders.remove(removed)?.let { container.removeView(it.block) }
        }
        for (added in min(oldRange.first - 1, last) downTo first) container.addView(buildChapterBlock(added), 0)
        for (added in max(oldRange.last + 1, first)..last) container.addView(buildChapterBlock(added))

        adjustingRange = true
        doOnPreDraw {
            adjustingRange = false
            rangeAnchor = null
            if (pendingPosition == null && anchorBlock.parent === container) {
                scrollToY(y + anchorBlock.top - oldTop)
                updateVisible()
            }
        }
    }

    fun visibleChapter(): Int {
        pendingPosition?.let { return it.anchor.chapterIndex }
        val y = scrollView.scrollY
        for (i in 0 until container.childCount) {
            val child = container.getChildAt(i)
            if (child.bottom > y) return child.tag as Int
        }
        return range.last
    }

    fun ratioOf(ci: Int): Float {
        val target = pendingPosition ?: unloadedPosition
        if (target?.anchor?.chapterIndex == ci && target.ratio != null) return target.ratio
        val blk = holders[ci]?.block ?: return 0f
        return ((scrollView.scrollY - blk.top).toFloat() / blk.height.coerceAtLeast(1)).coerceIn(0f, 1f)
    }

    fun pendingRatio(): Float? = (pendingPosition ?: unloadedPosition)?.ratio

    fun scrollToChapter(ci: Int, ratio: Float) {
        val h = handle ?: return
        if (ci !in h.chapters.indices) return
        if (holders[ci] == null) rebuildChaptersRange(ci)
        place(Position(ReadingAnchor(ci, 0), ratio.coerceIn(0f, 1f)))
    }

    private fun updateVisible() {
        val ci = visibleChapter()
        onVisibleChapter?.invoke(ci)
        onScrollRatio?.invoke(ci, ratioOf(ci))
    }

    fun gotoChapter(ci: Int, atEnd: Boolean = false) {
        val h = handle ?: return
        if (ci !in h.chapters.indices) return
        rebuildChaptersRange(ci)
        if (atEnd) scrollToChapter(ci, 1f) else place(Position(ReadingAnchor(ci, 0)))
    }

    fun scrollPage(next: Boolean) {
        scrollView.smoothScrollBy(0, (if (next) 1 else -1) * (scrollView.height * 0.90).toInt())
    }

    fun autoScrollStep(dtMs: Long, speed: Float) {
        ensureRange()
        scrollView.scrollBy(0, (speed * 30 * dtMs / 1000f).toInt().coerceAtLeast(1))
        val maxS = container.height - scrollView.height
        if (scrollView.scrollY >= maxS - 1 && range.last < (handle?.chapters?.size ?: 0) - 1) {
            ensureRange()
        }
    }
}
