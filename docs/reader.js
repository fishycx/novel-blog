(() => {
  "use strict";
  const KEY = "novel.read.v1";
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

  const params = new URLSearchParams(location.search);
  let book = null;
  let chapters = [];
  let current = null;
  let index = 0;
  let resume = false;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { saved = {}; }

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

  function savePosition() {
    if (!current) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({
        chapter: current.id,
        scroll: Math.round(window.scrollY),
        updated: Date.now()
      }));
    } catch (e) {}
  }

  let saveTimer = null;
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(savePosition, 180);
  }

  function updateProgress() {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 1;
    progressBar.style.width = (p * 100) + "%";
  }

  function renderToc() {
    tocList.innerHTML = chapters.map((c) => `<a href="?ch=${c.id}" class="${c.id === current.id ? "active" : ""}" data-ch="${c.id}">
      <span class="n">${String(c.id).padStart(2, "0")}</span><span>${escapeHtml(c.shortTitle)}</span>
    </a>`).join("");
    const active = tocList.querySelector("a.active");
    if (active) active.scrollIntoView({ block: "center" });
  }

  function renderChapter() {
    current = chapters[index];
    document.title = `${current.title} · 直播修仙初体验`;
    topTitle.textContent = current.title;
    chapterMeta.textContent = `第 ${current.id} 章 · ${current.chars.toLocaleString()} 字`;
    chapterTitle.textContent = current.shortTitle;
    content.innerHTML = current.html;
    const prev = index > 0 ? chapters[index - 1] : null;
    const next = index < chapters.length - 1 ? chapters[index + 1] : null;
    chapterNav.innerHTML = `${prev ? `<a class="prev" href="?ch=${prev.id}">← ${escapeHtml(prev.title)}</a>` : "<span></span>"}${next ? `<a class="next" href="?ch=${next.id}">${escapeHtml(next.title)} →</a>` : "<span></span>"}`;
    renderToc();
    updateProgress();
    if (resume && saved.chapter === current.id && Number(saved.scroll) > 0) {
      setTimeout(() => window.scrollTo(0, Number(saved.scroll)), 80);
    } else {
      window.scrollTo(0, 0);
    }
    savePosition();
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function openToc() {
    toc.classList.add("open");
    overlay.classList.add("show");
  }
  function closeToc() {
    toc.classList.remove("open");
    overlay.classList.remove("show");
  }

  async function init() {
    applyTheme();
    applyFont();
    try {
      const res = await fetch("chapters.json", { cache: "no-cache" });
      if (!res.ok) throw new Error("加载失败");
      book = await res.json();
      chapters = book.chapters || [];
      if (!chapters.length) throw new Error("没有章节");
      let ch = parseInt(params.get("ch"), 10);
      resume = params.get("resume") === "1" || !params.has("ch");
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

  $("tocBtn").addEventListener("click", () => {
    if (toc.classList.contains("open")) closeToc(); else openToc();
  });
  $("tocClose").addEventListener("click", closeToc);
  overlay.addEventListener("click", closeToc);
  $("themeBtn").addEventListener("click", () => {
    const i = themes.findIndex((t) => t.id === theme);
    theme = themes[(i + 1) % themes.length].id;
    applyTheme();
    toast("主题：" + themes.find((t) => t.id === theme).label);
  });
  fontUp.addEventListener("click", () => {
    fontSize = Math.min(26, fontSize + 1);
    applyFont();
    toast("字号：" + fontSize + "px");
  });
  fontDown.addEventListener("click", () => {
    fontSize = Math.max(15, fontSize - 1);
    applyFont();
    toast("字号：" + fontSize + "px");
  });

  window.addEventListener("scroll", () => {
    updateProgress();
    scheduleSave();
  }, { passive: true });
  window.addEventListener("beforeunload", savePosition);

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { closeToc(); return; }
    if (e.key === "ArrowLeft" && index > 0) {
      location.href = "?ch=" + chapters[index - 1].id;
    } else if (e.key === "ArrowRight" && index < chapters.length - 1) {
      location.href = "?ch=" + chapters[index + 1].id;
    }
  });

  init();
})();
