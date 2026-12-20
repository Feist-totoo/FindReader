package com.quark.reader

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class ReadingToolsTest {
    @Test fun excerptAtNewlineAndInsideVeryLongParagraphStaysNearPressedText() {
        assertEquals("第二段", "\n第一段\n第二段\n".substring(ReadingTools.excerptRange("\n第一段\n第二段\n",4)))
        val long="晨光".repeat(3000)
        val range=ReadingTools.excerptRange(long,4500)
        assertTrue(4500 in range); assertTrue(range.count()<=2000)
        assertTrue(ReadingTools.excerptRange("",0).isEmpty())
    }
    @Test fun ordinalSearchKeepsOriginalIndexInReverseOrder() {
        val titles=(1..10000).map { "第${it}章 山间来信" }
        assertEquals(listOf(9997),ReadingTools.catalogue(titles,"９９９８",true))
        assertEquals(listOf(9999,9998),ReadingTools.catalogue(titles,"山间来信",true).take(2))
        assertTrue(ReadingTools.catalogue(titles,"999999999999999999999",false).isEmpty())
    }
    @Test fun queryMatchesTextAndEmptyRestoresCatalogue() {
        val titles=listOf("晨光","长夜","又见晨光")
        assertEquals(listOf(0,2),ReadingTools.catalogue(titles,"晨光",false))
        assertEquals(listOf(0,1,2),ReadingTools.catalogue(titles," ",false))
    }
    @Test fun bookmarkSurvivesJsonWithUnicodeAndStableChapterUrl() {
        val mark=ReaderBookmark(chapter=2,url="https://example.org/3",offset=12,title="第三章",quote="风起🌿",note="重读")
        assertEquals(mark,ReaderBookmark.fromJson(JSONObject(mark.toJson().toString())))
    }
    @Test fun bookmarkFindsShiftedTextAndNearestDuplicate() {
        val mark=ReaderBookmark(chapter=0,offset=8,title="",quote="晨光")
        assertEquals(9 to true,ReadingTools.locate("晨光1234567晨光",mark))
        assertEquals(2 to false,ReadingTools.locate("新正文",mark))
    }
    @Test fun checkpointsResumeUrlsAfterReorderedAndExpandedCatalogue() {
        val old=DownloadCheckpoint(state="running").advance("a",listOf("a","b"))
        val restored=DownloadCheckpoint.fromJson(JSONObject(old.toJson().toString()))
        assertEquals("b",restored.nextUrl)
        assertEquals(listOf("c","b"),restored.remaining(listOf("c","a","b","b")))
        val done=restored.advance("b",listOf("a","b"))
        assertEquals("done",done.state)
        assertEquals(listOf("c"),done.remaining(listOf("a","b","c")))
    }
    @Test fun failedAndPausedCheckpointsKeepExactUnfinishedUrl() {
        val saved=DownloadCheckpoint().advance("1",listOf("1","2","3"))
        for(state in listOf("error","paused")) {
            val retry=DownloadCheckpoint.fromJson(JSONObject(saved.copy(state=state,message="offline").toJson().toString()))
            assertEquals(listOf("2","3"),retry.remaining(listOf("1","2","3")))
            assertEquals("2",retry.nextUrl)
        }
    }
    @Test fun emptyLegacyDownloadStateIsResumable() {
        val legacy=DownloadCheckpoint.fromJson(JSONObject())
        assertEquals("paused",legacy.state)
        assertEquals(listOf("1"),legacy.remaining(listOf("1")))
    }
    @Test fun clearAndRemoveReaddInvalidateOnlyTheirBook() {
        val epochs=CacheGenerations(); val old=epochs.current("a")
        epochs.invalidate("a")
        assertFalse(epochs.matches("a",old)); assertTrue(epochs.matches("b",0))
        val afterClear=epochs.current("a"); epochs.invalidate("a")
        assertFalse(epochs.matches("a",afterClear))
    }
}
