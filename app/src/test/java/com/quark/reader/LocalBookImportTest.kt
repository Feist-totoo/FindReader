package com.quark.reader

import org.junit.Test
import org.junit.Assert.*

class LocalBookImportTest {
    @Test fun allowsNineBooksAndOneZip() {
        LocalBookImport.validate((1..9).map { "$it.TXT" })
        LocalBookImport.validate(listOf("book.epub", "book.txt"))
        LocalBookImport.validate(listOf("collection.ZIP"))
    }
    @Test fun rejectsTooManyMixedArchivesAndUnsupportedFiles() {
        listOf(emptyList(),(1..10).map { "$it.txt" },listOf("books.zip","book.txt"),listOf("one.zip","two.zip"),listOf("photo.jpg")).forEach { names ->
            assertTrue("Should reject $names",runCatching { LocalBookImport.validate(names) }.isFailure)
        }
    }
}
