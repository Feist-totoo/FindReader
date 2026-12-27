"use strict";
globalThis.ReaderBookmarks = function ({
  article,
  anchor,
  restore,
  openChapter,
  state,
  updateBook,
  closeMenu,
  catalogue,
}) {
  const $ = (id) => document.getElementById(id),
    blocks = (section) =>
      Array.from(section.querySelectorAll("p,h2,h3,h4,li,pre,img.epub-image"));
  let draft, captured;
  function selection() {
    const selected = getSelection();
    if (!selected?.rangeCount || selected.isCollapsed) return null;
    const range = selected.getRangeAt(0);
    const element = (
      range.startContainer.nodeType === 1
        ? range.startContainer
        : range.startContainer.parentElement
    )?.closest("p,h2,h3,h4,li,pre");
    if (
      !element ||
      !article.contains(element) ||
      !element.contains(range.endContainer)
    )
      return null;
    const section = element.closest(".chapter"),
      prefix = range.cloneRange();
    prefix.selectNodeContents(element);
    prefix.setEnd(range.startContainer, range.startOffset);
    const quote = range.toString().slice(0, 2000);
    return {
      anchor: {
        url: section.dataset.url,
        index: blocks(section).indexOf(element),
        charOffset: prefix.toString().length,
        ratio: 0.01,
      },
      quote,
    };
  }
  function tab(showMarks) {
    $("toc-bookmarks-panel").hidden = !showMarks;
    $("toc-chapters-panel").hidden = showMarks;
    $("toc-bookmarks-tab").setAttribute("aria-pressed", String(showMarks));
    $("toc-chapters-tab").setAttribute("aria-pressed", String(!showMarks));
    if (showMarks) render().catch(ReaderClient.error);
    else requestAnimationFrame(catalogue);
  }
  async function render() {
    const { bookId } = state(),
      book = bookId ? await ReaderStore.get(bookId) : null;
    if (book) updateBook(book);
    $("bookmark-add").disabled = !book;
    const list = $("bookmark-list");
    list.replaceChildren();
    const marks = [...(book?.bookmarks || [])].sort(
      (a, b) => b.created - a.created,
    );
    if (!marks.length) {
      const text = document.createElement("p");
      text.textContent = book ? "暂无书签" : "加入书架后可保存书签";
      list.append(text);
    }
    for (const mark of marks) {
      const row = document.createElement("section"),
        jump = document.createElement("button"),
        title = document.createElement("small"),
        quote = document.createElement("blockquote"),
        note = document.createElement("p"),
        edit = document.createElement("button"),
        remove = document.createElement("button"),
        actions = document.createElement("div");
      row.className = "bookmark-row";
      jump.className = "bookmark-jump";
      title.textContent = mark.title;
      quote.textContent = mark.quote || "阅读位置";
      note.textContent = mark.note;
      jump.append(title, quote, note);
      jump.onclick = () => jumpTo(mark).catch(ReaderClient.error);
      edit.textContent = "编辑";
      edit.onclick = () => editMark(mark);
      remove.textContent = "删除";
      remove.onclick = async () => {
        try {
          await ReaderStore.removeBookmark(bookId, mark.id);
          await render();
        } catch (e) {
          ReaderClient.error(e);
        }
      };
      actions.className = "bookmark-actions";
      actions.append(edit, remove);
      row.append(jump, actions);
      list.append(row);
    }
  }
  function editMark(mark) {
    draft = structuredClone(mark);
    $("bookmark-quote").textContent = draft.quote || "阅读位置";
    $("bookmark-note").value = draft.note || "";
    $("bookmark-editor").showModal();
  }
  function add() {
    const { bookId, data } = state();
    if (!bookId) {
      ReaderClient.error("先加入书架，再保存书签");
      return;
    }
    const position = captured || selection() || { anchor: anchor() };
    captured = null;
    const section = Array.from(article.children).find(
      (s) => s.dataset.url === position.anchor.url,
    );
    const block = section && blocks(section)[position.anchor.index];
    position.quote ??=
      block?.textContent.slice(
        position.anchor.charOffset || 0,
        (position.anchor.charOffset || 0) + 160,
      ) || "";
    editMark({
      ...position,
      title:
        section?.dataset.title ||
        section?.querySelector("h2")?.textContent ||
        data.title,
      note: "",
    });
  }
  function show() {
    closeMenu();
    $("more").close();
    tab(true);
    if (!$("toc").open) $("toc").showModal();
  }
  for (const id of ["bookmark-add", "bookmark-quick"]) {
    $(id).onpointerdown = () => {
      captured = selection();
    };
    $(id).onclick = add;
  }
  $("bookmark-open").onclick = show;
  $("toc-bookmarks-tab").onclick = () => tab(true);
  $("toc-chapters-tab").onclick = () => tab(false);
  $("bookmark-form").onsubmit = async (event) => {
    event.preventDefault();
    if (!draft) return;
    const button =
      event.submitter ||
      $("bookmark-form").querySelector("button[type=submit]");
    button.disabled = true;
    try {
      const { bookId } = state();
      await ReaderStore.saveBookmark(bookId, {
        ...draft,
        note: $("bookmark-note").value,
      });
      draft = null;
      $("bookmark-editor").close();
      await render();
      ReaderClient.error("书签已保存");
    } catch (e) {
      ReaderClient.error(e);
    } finally {
      button.disabled = false;
    }
  };
  function highlight(element, offset, length) {
    document
      .querySelectorAll(".bookmark-focus")
      .forEach((el) => el.classList.remove("bookmark-focus"));
    element.classList.add("bookmark-focus");
    if (globalThis.Highlight && CSS.highlights && length) {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT),
        range = document.createRange();
      let node,
        left = offset,
        remaining = length,
        started = false;
      while ((node = walker.nextNode())) {
        if (!started && left >= node.length) {
          left -= node.length;
          continue;
        }
        if (!started) {
          range.setStart(node, left);
          started = true;
        }
        const available = node.length - left;
        if (remaining <= available) {
          range.setEnd(node, left + remaining);
          CSS.highlights.set("bookmark", new Highlight(range));
          break;
        }
        remaining -= available;
        left = 0;
      }
    }
  }
  function land(mark) {
    const section = Array.from(article.children).find(
      (s) => s.dataset.url === mark.anchor.url,
    );
    if (!section) return false;
    const elements = blocks(section),
      position = ReaderTools.locateQuote(
        elements.map((el) => el.textContent),
        mark,
      );
    restore(position);
    const el = elements[position.index];
    CSS.highlights?.delete("bookmark");
    if (el)
      highlight(
        el,
        position.charOffset || 0,
        position.exact ? mark.quote.length : 0,
      );
    if (mark.quote && !position.exact)
      ReaderClient.error("原文有变化，已定位到原位置");
    return true;
  }
  async function jumpTo(mark) {
    $("toc").close();
    closeMenu();
    const { bookId } = state();
    if (
      Array.from(article.children).some(
        (s) => s.dataset.url === mark.anchor.url,
      )
    ) {
      requestAnimationFrame(() => requestAnimationFrame(() => land(mark)));
    } else {
      const tab = await browser.tabs.getCurrent();
      await browser.storage.session.set({
        ["bookmarkJump:" + tab.id]: {
          bookId,
          markId: mark.id,
          url: mark.anchor.url,
        },
      });
      await openChapter(mark.anchor.url);
    }
  }
  async function restorePending() {
    const tab = await browser.tabs.getCurrent(),
      key = "bookmarkJump:" + tab.id;
    const request = (await browser.storage.session.get(key))[key];
    if (!request) return;
    await browser.storage.session.remove(key);
    const { bookId, data } = state();
    if (request.bookId !== bookId || request.url !== data.url) return;
    const book = await ReaderStore.get(bookId),
      mark = book?.bookmarks?.find((m) => m.id === request.markId);
    if (mark) land(mark);
  }
  return { tab, restorePending };
};
