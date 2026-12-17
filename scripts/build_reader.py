#!/usr/bin/env python3
"""Build the static novel reader data from 正文/第1卷/*.md."""
from pathlib import Path
import html
import json
import re

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "正文" / "第1卷"
OUT = ROOT / "docs"
OUT.mkdir(exist_ok=True)


def inline(text):
    text = html.escape(text, quote=False)
    text = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", lambda m: f'<a href="{html.escape(m.group(2), quote=True)}">{m.group(1)}</a>', text)
    text = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)
    text = re.sub(r"`([^`]+)`", r"<code>\1</code>", text)
    return text


def parse_paragraphs(lines):
    out = []
    i = 0
    n = len(lines)
    while i < n:
        line = lines[i]
        stripped = line.strip()

        if not stripped:
            i += 1
            continue

        if stripped in ("---", "***", "___"):
            out.append('<hr class="scene-break">')
            i += 1
            continue

        m = re.match(r"^(#{1,3})\s+(.*)$", stripped)
        if m:
            level = len(m.group(1)) + 1  # h1 in source is chapter title; body headings h2/h3
            level = min(level, 4)
            out.append(f"<h{level}>{inline(m.group(2))}</h{level}>")
            i += 1
            continue

        if stripped.startswith("> "):
            quote = []
            while i < n and lines[i].strip().startswith("> "):
                quote.append(inline(lines[i].strip()[2:]))
                i += 1
            out.append("<blockquote>" + "".join(f"<p>{q}</p>" for q in quote) + "</blockquote>")
            continue

        if re.match(r"^[-*]\s+", stripped):
            items = []
            while i < n and re.match(r"^[-*]\s+", lines[i].strip()):
                clean = re.sub(r"^[-*]\s+", "", lines[i].strip())
                items.append(f"<li>{inline(clean)}</li>")
                i += 1
            out.append("<ul>" + "".join(items) + "</ul>")
            continue

        if re.match(r"^\d+\.\s+", stripped):
            items = []
            while i < n and re.match(r"^\d+\.\s+", lines[i].strip()):
                clean = re.sub(r"^\d+\.\s+", "", lines[i].strip())
                items.append(f"<li>{inline(clean)}</li>")
                i += 1
            out.append("<ol>" + "".join(items) + "</ol>")
            continue

        # paragraph: gather until blank or a new block marker
        para = [stripped]
        i += 1
        while i < n:
            nxt = lines[i].strip()
            if not nxt or re.match(r"^(#{1,3})\s+|^> |^[-*]\s+|^\d+\.\s+|^---$", nxt):
                break
            para.append(nxt)
            i += 1
        out.append("<p>" + "<br>".join(inline(x) for x in para) + "</p>")
    return "\n".join(out)


def build_chapter(path):
    text = path.read_text(encoding="utf-8").replace("\r\n", "\n").replace("\r", "\n")
    lines = text.splitlines()
    title = ""
    if lines and lines[0].startswith("#"):
        title = lines[0].lstrip("# ").strip()
        lines = lines[1:]
    # Remove the author metadata block (## 章节信息 ... ---)
    body_lines = lines
    for idx, line in enumerate(lines):
        if line.strip().startswith("## 章节信息"):
            sep = None
            for j in range(idx + 1, len(lines)):
                if lines[j].strip() == "---":
                    sep = j
                    break
            if sep is not None:
                body_lines = lines[sep + 1:]
            else:
                body_lines = lines[idx + 1:]
            break
    body_text = "\n".join(body_lines).strip()
    m = re.search(r"第(\d+)章", path.name)
    number = int(m.group(1)) if m else 0
    short = title.split(" ", 1)[1] if " " in title else title
    cjk = len(re.findall(r"[\u4e00-\u9fff]", body_text))
    body_html = parse_paragraphs(body_text.splitlines())
    plain = html.unescape(re.sub(r"<[^>]+>", "", body_html))
    plain = re.sub(r"\s+", " ", plain).strip()
    return {
        "id": number,
        "title": title,
        "shortTitle": short,
        "chars": cjk,
        "html": body_html,
        "text": plain,
    }


chapters = sorted((build_chapter(p) for p in SRC.glob("*.md")), key=lambda c: c["id"])
data = {
    "title": "直播修仙初体验",
    "altTitle": "我在都市修仙，系统却让我当网红",
    "author": "fishycx",
    "aigc": True,
    "description": "失业程序员林风在绝境中获得“修仙网红系统”，被迫通过直播修炼赚钱生存，并逐渐发现灵气复苏的真相。",
    "tags": ["现代修仙", "直播", "系统流", "科学修仙"],
    "chapterCount": len(chapters),
    "totalChars": sum(c["chars"] for c in chapters),
    "chapters": chapters,
}
(OUT / "chapters.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"chapters={len(chapters)} chars={data['totalChars']} bytes={(OUT / 'chapters.json').stat().st_size}")
