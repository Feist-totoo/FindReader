package com.quark.reader

import org.junit.Test
import org.junit.Assert.*

class LocalBookImportTest {
    @Test fun allowsNineBooksAndOneZip() {
        LocalBookImport.validate((1..9).map { "$it.TXT" })
        LocalBookImport.validate(listOf("book.epub", "book.txt"))
        LocalBookImport.validate(listOf("collection.ZIP"))
    }
    @Test fun convertedBooksAndDiscovery() {
        LocalBookImport.validate(listOf("笔记.doc","合同.DOCX","排版.Pdf","书.txt"))
        LocalBookImport.validate(listOf("合集.RAR"))
        assertTrue(BookDiscovery.accepts("Test.EpUb"))
        assertTrue(BookDiscovery.accepts("笔记.TXT"))
        for (n in listOf(".tmp.txt","副本.pdf","~$"+"副本.txt","备份.txt.7z"))assertFalse(BookDiscovery.accepts(n))
    }
    @Test fun rejectsTooManyMixedArchivesAndUnsupportedFiles() {
        listOf(emptyList(),(1..10).map { "$it.txt" },listOf("books.zip","book.txt"),listOf("one.zip","two.zip"),listOf("photo.jpg"),listOf("a.rar","b.txt"),listOf("a.rar","b.zip")).forEach { names ->
            assertTrue("Should reject $names",runCatching { LocalBookImport.validate(names) }.isFailure)
        }
    }
}
