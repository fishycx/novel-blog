#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从正文重建 .webnovel/state.json（进度、角色、关键状态）"""
import glob, re, json, os, shutil

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
SP = '.webnovel/state.json'

state = json.load(open(SP, encoding='utf-8'))

files = sorted(glob.glob('正文/第1卷/*.md'), key=lambda x: int(re.search(r'第(\d+)章', x).group(1)))


def body_of(path):
    t = open(path, encoding='utf-8').read()
    return t, re.sub(r'## 章节信息.*?\n---\n', '', t, flags=re.S)


def cn_count(s):
    return len(re.findall(r'[\u4e00-\u9fff]', s))


# ---------- 数据抽取 ----------
rows = []
total_cn = 0
for f in files:
    t, body = body_of(f)
    n = int(re.search(r'第(\d+)章', f).group(1))
    title = re.search(r'第\d+章[- ](.*?)\.md', f).group(1)
    tm = re.search(r'\*\*时间\*\*：(.+)', t)
    date = tm.group(1).strip() if tm else ''
    loc = re.search(r'\*\*地点\*\*：(.+)', t)
    location = loc.group(1).strip() if loc else ''
    cn = cn_count(body)
    total_cn += cn
    # 境界：取本章最后出现的
    realms = re.findall(r'炼气期[一二三四五六七八九十]+层', t)
    # 粉丝：只认"粉丝数/粉丝"后紧跟的数值，排除列表式暴涨
    fans = []
    for m in re.finditer(r'粉丝(?:数)?(?:已经|已)?(?:突破|达到|涨到|从[\d]+涨到|变成)?\s*([0-9]+)', t):
        v = int(m.group(1))
        if v >= 10:  # 排除"粉丝0变成1"之类的噪声
            fans.append(v)
    # 人气值（系统面板）
    pops = [int(x) for x in re.findall(r'【人气值[：:]\s*([0-9]+)】', t)]
    rows.append(dict(n=n, title=title, date=date, location=location, cn=cn,
                     realm=realms[-1] if realms else '', fans=fans, pops=pops))
    state['chapter_meta'][str(n)] = {
        "title": title,
        "word_count": cn,
        "written_date": date.split('，')[0] if date else '',
        "key_events": state.get('chapter_meta', {}).get(str(n), {}).get('key_events', []),
        "new_characters": state.get('chapter_meta', {}).get(str(n), {}).get('new_characters', []),
        "new_locations": [location] if location else [],
        "foreshadowing": state.get('chapter_meta', {}).get(str(n), {}).get('foreshadowing', []),
        "reading_power": state.get('chapter_meta', {}).get(str(n), {}).get('reading_power', {}),
    }

last = rows[-1]

# ---------- 进度 ----------
state['progress'].update({
    "current_chapter": last['n'],
    "total_words": total_cn,
    "last_updated": "2026-12-03 08:55:00",
    "current_volume": 1,
    "volumes_planned": [{
        "volume": 1,
        "name": "直播修仙初体验",
        "chapters": "1-50",
        "status": "in_progress",
        "target_realm": "筑基期",
        "chapters_written": last['n'],
        "words_written": total_cn,
    }],
})

# ---------- 主角状态 ----------
ps = state['protagonist_state']
ps['power'] = {
    "realm": "炼气期",
    "layer": 3,
    "bottleneck": "炼气期三层巅峰（准备突破四层）",
    "progress": 0.8
}
ps['location'] = {"current": last['location'], "last_chapter": last['n']}
gf = ps['golden_finger']
gf.update({
    "level": 4,
    "skills": ["基础吐纳法", "清风咒", "灵气护盾", "多气流控制"],
    "current_task": "推动变革 / 灵物观察 / 修为提升",
    "task_progress": "30% / 60% / 40%",
    "task_deadline": "",
})
ps['social'] = {
    "fans": 3000,
    "viewers": 800,
    "popularity": 5200,
    "donations": None,
}
ps['financial']['bank_balance'] = 3704.0  # 第8章最后明确余额；后续未再给出确切数字

# ---------- 伏笔 / 线索 ----------
state['plot_threads'] = {
    "active_threads": [
        {"id": "T1", "name": "灵气复苏真相", "planted_chapter": 1, "target_chapter": 50,
         "status": "active", "tier": "core", "notes": "第1章异常天象埋线，第21章正式展开调查"},
        {"id": "T2", "name": "系统来源之谜", "planted_chapter": 1, "target_chapter": 100,
         "status": "active", "tier": "core", "notes": "系统为何绑定林风，创造者目的待揭"},
        {"id": "T3", "name": "传统派打压线", "planted_chapter": 18, "target_chapter": 50,
         "status": "active", "tier": "sub", "notes": "守正长老为首，第27-32章激化，第33章意外胜利后暂缓"},
        {"id": "T4", "name": "突破四层的准备", "planted_chapter": 33, "target_chapter": 40,
         "status": "active", "tier": "sub", "notes": "目标一个月内炼气期三层巅峰，冲刺四层"},
        {"id": "T5", "name": "金锋/铁山的后续", "planted_chapter": 29, "target_chapter": 45,
         "status": "active", "tier": "decoration", "notes": "对决后对手态度待转变"},
    ],
    "foreshadowing": []
}

# ---------- strand 追踪（爽点节奏） ----------
# quest=任务/主线推进, fire=冲突/打脸, constellation=日常/世界观铺陈
strand_map = {
    1: 'quest', 2: 'quest', 3: 'fire', 4: 'fire', 5: 'fire', 6: 'fire', 7: 'quest',
    8: 'constellation', 9: 'quest', 10: 'constellation', 11: 'constellation', 12: 'constellation',
    13: 'constellation', 14: 'constellation', 15: 'constellation', 16: 'constellation',
    17: 'constellation', 18: 'fire', 19: 'quest', 20: 'constellation', 21: 'quest',
    22: 'quest', 23: 'quest', 24: 'quest', 25: 'fire', 26: 'constellation', 27: 'fire',
    28: 'fire', 29: 'fire', 30: 'quest', 31: 'fire', 32: 'fire', 33: 'fire',
}
hist = []
last_switch = 1
since = 0
cur = strand_map[1]
for r in rows:
    s = strand_map.get(r['n'], 'quest')
    if s != cur:
        cur = s
        last_switch = r['n']
        since = 0
    else:
        since += 1
    hist.append({"chapter": r['n'], "strand": s, "strength": 7 if s == 'fire' else 6})
state['strand_tracker'] = {
    "last_quest_chapter": max([h['chapter'] for h in hist if h['strand'] == 'quest'], default=0),
    "last_fire_chapter": max([h['chapter'] for h in hist if h['strand'] == 'fire'], default=0),
    "last_constellation_chapter": max([h['chapter'] for h in hist if h['strand'] == 'constellation'], default=0),
    "current_dominant": cur,
    "chapters_since_switch": since,
    "history": hist,
}

json.dump(state, open(SP, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

# ---------- 控制台报告 ----------
print(f'✅ state.json 已重建')
print(f'   章节: {len(rows)}  总中文字数: {total_cn}')
print(f'   当前境界: 炼气期{ps["power"]["layer"]}层  ({ps["power"]["bottleneck"]})')
print(f'   粉丝: {ps["social"]["fans"]}  人气: {ps["social"]["popularity"]}')
print(f'   埋伏笔: {len(state["plot_threads"]["active_threads"])} 条')
print(f'   strand 历史: {len(hist)} 章, 主导={cur}, 已连续{since}章未切换')
