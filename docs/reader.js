(() => {
  "use strict";
  const KEY = "novel.read.v1";
  const PROGRESS_KEY = "novel.progress.v1";
  const BOOKMARK_KEY = "novel.bookmarks.v1";
  const ANNOTATION_KEY = "novel.annotations.v1";
  const FONT_KEY = "novel.font.v1";
  const THEME_KEY = "novel.theme.v1";

  const $ = (id) => document.getElementById(id);
  const content = $("content");
  const chapterTitle = $("chapterTitle");
  const chapterMeta = $("chapterMeta");
  const topTitle = $("topTitle");
  const chapterNav = $("chapterNav");
  const toc = $("toc");
  const tocList = $("tocList");
  const overlay = $("overlay");
  const progressBar = $("progressBar");
  const toastEl = $("toast");
  const themeBtn = $("themeBtn");
  const fontUp = $("fontUp");
  const fontDown = $("fontDown");
  const bookmarkBtn = $("bookmarkBtn");
  const shareBtn = $("shareBtn");
  const selToolbar = $("selToolbar");
  const noteSelection = $("noteSelection");

  const params = new URLSearchParams(location.search);
  let book = null;
  let chapters = [];
  let current = null;
  let index = 0;
  let resume = false;
  let posParam = null;
  let annParam = null;
  let qParam = null;
  let pendingQuote = "";
  let saved = {};
  let progress = {};
  let bookmarks = [];
  let annotations = [];

  function read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
  saved = read(KEY, {}) || {};
  progress = read(PROGRESS_KEY, {}) || {};
  bookmarks = read(BOOKMARK_KEY, []) || [];
  annotations = read(ANNOTATION_KEY, []) || [];

  const themes = [
    { id: "paper", label: "纸白" },
    { id: "sepia", label: "暖黄" },
    { id: "dark", label: "夜间" }
  ];
  let theme = localStorage.getItem(THEME_KEY) || "paper";
  if (!themes.some((t) => t.id === theme)) theme = "paper";
  let fontSize = parseInt(localStorage.getItem(FONT_KEY) || "18", 10);
  if (!Number.isFinite(fontSize)) fontSize = 18;
  fontSize = Math.min(26, Math.max(15, fontSize));

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => toastEl.classList.remove("show"), 1400);
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function applyTheme() {
    document.documentElement.dataset.theme = theme;
    const item = themes.find((t) => t.id === theme) || themes[0];
    themeBtn.textContent = item.label;
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) {}
  }
  function applyFont() {
    document.documentElement.style.setProperty("--fs", fontSize + "px");
    try { localStorage.setItem(FONT_KEY, String(fontSize)); } catch (e) {}
  }
  function percentNow() {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    return max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 1;
  }
  function updateProgress() {
    progressBar.style.width = (percentNow() * 100) + "%";
  }
  function savePosition() {
    if (!current) return;
    const pct = Number(percentNow().toFixed(3));
    progress[current.id] = {
      percent: pct,
      scroll: Math.round(window.scrollY),
      finished: pct >= 0.98,
      updated: Date.now()
    };
    write(PROGRESS_KEY, progress);
    write(KEY, { chapter: current.id, scroll: Math.round(window.scrollY), updated: Date.now() });
  }
  let saveTimer = null;
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(savePosition, 180);
  }

  function renderToc() {
    tocList.innerHTML = chapters.map((c) => {
      const p = progress[c.id] ? Math.round((progress[c.id].percent || 0) * 100) : 0;
      const pct = p >= 98 ? "✓" : p > 0 ? p + "%" : "";
      return `<a href="?ch=${c.id}" class="${c.id === current.id ? "active" : ""}" data-ch="${c.id}">
        <span class="n">${String(c.id).padStart(2, "0")}</span><span>${escapeHtml(c.shortTitle)}</span><span class="pct">${pct}</span>
      </a>`;
    }).join("");
    const active = tocList.querySelector("a.active");
    if (active) active.scrollIntoView({ block: "center" });
  }

  // ---------- search hit / annotations ----------
  function highlightSearch(query) {
    if (!query) return null;
    const lower = query.toLowerCase();
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const idx = node.nodeValue.toLowerCase().indexOf(lower);
      if (idx >= 0) {
        const range = document.createRange();
        range.setStart(node, idx);
        range.setEnd(node, idx + query.length);
        const mark = document.createElement("mark");
        mark.className = "search-hit";
        try { range.surroundContents(mark); return mark; } catch (e) {}
      }
    }
    return null;
  }

  function applyAnnotation(ann) {
    if (!ann || !ann.quote) return null;
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const idx = node.nodeValue.indexOf(ann.quote);
      if (idx >= 0) {
        const range = document.createRange();
        range.setStart(node, idx);
        range.setEnd(node, idx + ann.quote.length);
        const mark = document.createElement("mark");
        mark.className = "hl-" + (ann.color || "yellow");
        mark.dataset.ann = ann.id;
        if (ann.note) mark.title = ann.note;
        try { range.surroundContents(mark); return mark; } catch (e) {}
      }
    }
    return null;
  }

  function renderChapter() {
    current = chapters[index];
    document.title = `${current.title} · 直播修仙初体验`;
    topTitle.textContent = current.title;
    chapterMeta.textContent = `第 ${current.id} 章 · ${current.chars.toLocaleString()} 字`;
    chapterTitle.textContent = current.shortTitle;
    content.innerHTML = current.html;

    const searchMark = qParam ? highlightSearch(qParam) : null;
    let annMark = null;
    annotations.filter((a) => a.chapter === current.id).forEach((a) => {
      const m = applyAnnotation(a);
      if (m && annParam === a.id) annMark = m;
    });

    const prev = index > 0 ? chapters[index - 1] : null;
    const next = index < chapters.length - 1 ? chapters[index + 1] : null;
    chapterNav.innerHTML = `${prev ? `<a class="prev" href="?ch=${prev.id}">← ${escapeHtml(prev.title)}</a>` : "<span></span>"}${next ? `<a class="next" href="?ch=${next.id}">${escapeHtml(next.title)} →</a>` : "<span></span>"}`;
    renderToc();
    updateProgress();

    if (annMark && annParam) {
      annMark.classList.add("active-ann");
      setTimeout(() => annMark.scrollIntoView({ block: "center" }), 80);
    } else if (searchMark) {
      setTimeout(() => searchMark.scrollIntoView({ block: "center" }), 80);
    } else if (posParam !== null && Number.isFinite(posParam)) {
      setTimeout(() => window.scrollTo(0, posParam), 80);
    } else if (resume && saved.chapter === current.id && Number(saved.scroll) > 0) {
      setTimeout(() => window.scrollTo(0, Number(saved.scroll)), 80);
    } else {
      window.scrollTo(0, 0);
    }
    setTimeout(savePosition, 220);
  }

  // ---------- selection toolbar ----------
  function hideSelectionToolbar() {
    selToolbar.classList.remove("show");
    pendingQuote = "";
  }
  function showSelectionToolbar(range, quote) {
    pendingQuote = quote;
    selToolbar.classList.add("show");
    const rect = range.getBoundingClientRect();
    const tw = selToolbar.offsetWidth || 180;
    let left = rect.left + rect.width / 2 - tw / 2;
    left = Math.max(8, Math.min(window.innerWidth - tw - 8, left));
    let top = rect.top - 46;
    if (top < 8) top = rect.bottom + 8;
    selToolbar.style.left = left + "px";
    selToolbar.style.top = top + "px";
  }
  function handleSelection() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) { hideSelectionToolbar(); return; }
    const range = sel.getRangeAt(0);
    if (!content.contains(range.commonAncestorContainer)) { hideSelectionToolbar(); return; }
    const quote = sel.toString().replace(/\s+/g, " ").trim();
    if (!quote) { hideSelectionToolbar(); return; }
    showSelectionToolbar(range, quote);
  }
  function createAnnotation(color, note) {
    if (!current || !pendingQuote) return;
    const ann = {
      id: "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      chapter: current.id,
      quote: pendingQuote,
      note: note || "",
      color,
      createdAt: Date.now()
    };
    annotations.push(ann);
    write(ANNOTATION_KEY, annotations);
    const mark = applyAnnotation(ann);
    hideSelectionToolbar();
    try { window.getSelection().removeAllRanges(); } catch (e) {}
    toast(note ? "笔记已保存" : "已划线");
    if (!mark) toast("已保存；跨段落划线暂不高亮");
  }

  // ---------- bookmarks / share ----------
  function aroundExcerpt() {
    const p = document.elementFromPoint(window.innerWidth / 2, Math.min(window.innerHeight * 0.38, window.innerHeight - 4));
    const block = p && p.closest ? p.closest("article p, article blockquote, article h2, article h3") : null;
    const text = block ? block.textContent : (current.text || "");
    return text.replace(/\s+/g, " ").trim().slice(0, 120);
  }
  function addBookmark() {
    if (!current) return;
    const scroll = Math.round(window.scrollY);
    const dup = bookmarks.find((b) => b.chapter === current.id && Math.abs(Number(b.scroll) - scroll) < 40);
    if (dup) { toast("这个位置已经有书签"); return; }
    const b = {
      id: "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      chapter: current.id,
      scroll,
      percent: Number(percentNow().toFixed(3)),
      excerpt: aroundExcerpt(),
      createdAt: Date.now()
    };
    bookmarks.push(b);
    write(BOOKMARK_KEY, bookmarks);
    toast("书签已保存");
  }
  function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
    let line = "";
    let lines = 0;
    for (const ch of text) {
      if (ctx.measureText(line + ch).width > maxWidth && line) {
        ctx.fillText(line, x, y);
        line = ch;
        lines += 1;
        y += lineHeight;
        if (lines >= maxLines) return y;
      } else {
        line += ch;
      }
    }
    if (line) { ctx.fillText(line, x, y); y += lineHeight; }
    return y;
  }
  function makeShareCard() {
    if (!current) return;
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1440;
    const ctx = canvas.getContext("2d");
    const grad = ctx.createLinearGradient(0, 0, 1080, 1440);
    grad.addColorStop(0, "#173f38");
    grad.addColorStop(0.58, "#2f6b4f");
    grad.addColorStop(1, "#71301f");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1440);
    ctx.fillStyle = "rgba(255,255,255,.06)";
    for (let i = 0; i < 14; i++) ctx.fillRect(80 + i * 70, 0, 1, 1440);
    ctx.strokeStyle = "rgba(255,255,255,.18)";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(900, 190, 170, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#e8c88f";
    ctx.font = '600 26px "SF Mono", Menlo, monospace';
    ctx.fillText("AIGC · AI-ASSISTED FICTION", 78, 112);
    ctx.fillStyle = "#f7eddc";
    ctx.font = '700 92px "Songti SC", "STSong", serif';
    ctx.fillText("直播修仙", 78, 245);
    ctx.fillText("初体验", 78, 350);
    ctx.fillStyle = "#cfe0d2";
    ctx.font = '500 30px "SF Mono", Menlo, monospace';
    ctx.fillText("我在都市修仙，系统却让我当网红", 82, 420);
    ctx.fillStyle = "#f7eddc";
    ctx.font = '700 48px "Songti SC", "STSong", serif';
    ctx.fillText(`第${current.id}章`, 82, 560);
    ctx.font = '700 58px "Songti SC", "STSong", serif';
    ctx.fillText(current.shortTitle, 82, 640);
    ctx.fillStyle = "#d9e5db";
    ctx.font = '400 31px "Songti SC", "STSong", serif';
    wrapText(ctx, (current.text || "").slice(0, 120) + "…", 82, 760, 820, 54, 4);
    // QR
    ctx.fillStyle = "#fff";
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(760, 1080, 240, 240, 18); ctx.fill(); }
    else { ctx.fillRect(760, 1080, 240, 240); }
    const url = `https://novel.fishycx.top/read.html?ch=${current.id}`;
    ctx.fillStyle = "#e8c88f";
    ctx.font = '500 25px "SF Mono", Menlo, monospace';
    ctx.fillText("novel.fishycx.top", 82, 1230);
    ctx.fillStyle = "#cfe0d2";
    ctx.font = '400 22px "SF Mono", Menlo, monospace';
    ctx.fillText("扫码继续阅读", 82, 1280);
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      canvas.toBlob((blob) => {
        if (!blob) { toast("分享卡生成失败"); return; }
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `share-chapter-${current.id}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1500);
        toast("分享卡已生成");
      }, "image/png");
    };
    try {
      const qr = qrcode(0, "M");
      qr.addData(url);
      qr.make();
      const img = new Image();
      img.onload = () => { ctx.drawImage(img, 780, 1100, 200, 200); finish(); };
      img.onerror = finish;
      img.src = qr.createDataURL(6, 3);
    } catch (e) {
      finish();
    }
  }

  // ---------- TOC / theme / font ----------
  function openToc() { renderToc(); toc.classList.add("open"); overlay.classList.add("show"); }
  function closeToc() { toc.classList.remove("open"); overlay.classList.remove("show"); }

  async function init() {
    applyTheme(); applyFont();
    try {
      const res = await fetch("chapters.json", { cache: "no-cache" });
      if (!res.ok) throw new Error("加载失败");
      book = await res.json();
      chapters = book.chapters || [];
      if (!chapters.length) throw new Error("没有章节");
      let ch = parseInt(params.get("ch"), 10);
      resume = params.get("resume") === "1" || !params.has("ch");
      qParam = params.get("q");
      annParam = params.get("ann");
      const pos = params.get("pos");
      posParam = pos !== null && Number.isFinite(Number(pos)) ? Number(pos) : null;
      if (!Number.isFinite(ch)) ch = Number(saved.chapter) || chapters[0].id;
      index = chapters.findIndex((c) => c.id === ch);
      if (index < 0) index = 0;
      renderChapter();
    } catch (err) {
      chapterTitle.textContent = "加载失败";
      chapterMeta.textContent = "请刷新页面重试";
      content.innerHTML = '<p>小说数据加载失败。请通过网站访问，或刷新页面重试。</p>';
    }
  }

  $("tocBtn").addEventListener("click", () => { if (toc.classList.contains("open")) closeToc(); else openToc(); });
  $("tocClose").addEventListener("click", closeToc);
  overlay.addEventListener("click", closeToc);
  themeBtn.addEventListener("click", () => {
    const i = themes.findIndex((t) => t.id === theme);
    theme = themes[(i + 1) % themes.length].id;
    applyTheme(); toast("主题：" + themes.find((t) => t.id === theme).label);
  });
  fontUp.addEventListener("click", () => { fontSize = Math.min(26, fontSize + 1); applyFont(); toast("字号：" + fontSize + "px"); });
  fontDown.addEventListener("click", () => { fontSize = Math.max(15, fontSize - 1); applyFont(); toast("字号：" + fontSize + "px"); });
  bookmarkBtn.addEventListener("click", addBookmark);
  shareBtn.addEventListener("click", makeShareCard);

  content.addEventListener("mouseup", () => setTimeout(handleSelection, 10));
  content.addEventListener("touchend", () => setTimeout(handleSelection, 60));
  selToolbar.addEventListener("pointerdown", (e) => e.preventDefault());
  selToolbar.querySelectorAll("[data-color]").forEach((b) => b.addEventListener("click", () => createAnnotation(b.dataset.color, "")));
  noteSelection.addEventListener("click", () => {
    if (!pendingQuote) return;
    const note = prompt("写一句笔记 / 评论（可以留空）", "");
    if (note === null) { hideSelectionToolbar(); return; }
    createAnnotation("yellow", note.trim());
  });
  document.addEventListener("pointerdown", (e) => { if (!selToolbar.contains(e.target)) hideSelectionToolbar(); });
  document.addEventListener("scroll", hideSelectionToolbar, { passive: true });

  window.addEventListener("scroll", () => { updateProgress(); scheduleSave(); }, { passive: true });
  window.addEventListener("beforeunload", savePosition);
  window.addEventListener("load", () => { if (params.get("ch")) setTimeout(updateProgress, 200); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { closeToc(); hideSelectionToolbar(); return; }
    if (window.getSelection && String(window.getSelection()).length) return;
    if (e.key === "ArrowLeft" && index > 0) location.href = "?ch=" + chapters[index - 1].id;
    else if (e.key === "ArrowRight" && index < chapters.length - 1) location.href = "?ch=" + chapters[index + 1].id;
  });

  init();
})();
