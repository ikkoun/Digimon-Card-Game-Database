"""Claude 아티팩트 '알리시온 마스터 덱 티어'의 HTML에서 카드·덱 데이터를 뽑아 data/*.json 으로 저장한다.

사용법: python scripts/extract_from_artifact.py <아티팩트 index.html> [출력 폴더=data] [--db data/db]

--db 폴더에는 아티팩트 DB(decks, cards 컬렉션)를 db_list 결과 그대로 한 줄에
{"id": ..., "data": {...}} 형식으로 저장한 decks.jsonl, cards.jsonl 을 둔다.
"""
import argparse
import datetime
import json
import re
import sys
from pathlib import Path

COLOR_KO = {"Red": "적", "Blue": "청", "Yellow": "황", "Green": "녹", "Black": "흑", "Purple": "자", "White": "백"}
TYPE_KO = {"digimon": "디지몬", "egg": "디지타마", "tamer": "테이머", "option": "옵션"}
FORM_KO = {"成長期": "성장기", "成熟期": "성숙기", "完全体": "완전체", "究極体": "궁극체"}


def read_const(src, name):
    m = re.search(rf"const {name}\s*=\s*", src)
    i = m.end()
    try:
        val, _ = json.JSONDecoder().raw_decode(src[i:])
    except json.JSONDecodeError:
        # 작은따옴표로 쓴 단순한 JS 배열 (예: ARCH)
        import ast
        end = src.index("];" if src[i] == "[" else "\n};", i) + (1 if src[i] == "[" else 2)
        val = ast.literal_eval(src[i:end].replace("\n", " "))
    return val


def x_date(src):
    m = re.fullmatch(r"X:[^/]+/(\d{15,20})", src)
    if not m:
        return None
    ms = (int(m.group(1)) >> 22) + 1288834974657 + 9 * 3600 * 1000  # KST
    return datetime.datetime.fromtimestamp(ms / 1000, datetime.timezone.utc).strftime("%Y-%m-%d")


def src_url(s):
    t, _, v = s.partition(":")
    if t == "X":
        user, _, sid = v.partition("/")
        return f"https://x.com/{user}/status/{sid}"
    if t == "DC":
        return f"https://gall.dcinside.com/mgallery/board/view/?id=digimontcg&no={v}"
    if t == "JM":  # 디시인사이드 젬몬 마이너 갤러리
        return f"https://gall.dcinside.com/mgallery/board/view/?id=futre&no={v}"
    if t == "CN":
        return f"https://cardnexus.app/ja/digimon/decks/{v}"
    if t == "WEB" and v.startswith("https://"):
        return v
    if t == "YT":
        return f"https://www.youtube.com/watch?v={v}"
    return None


TIER_TH = (12, 6, 3)  # 마스터 달성 보고 수: 이상이면 S, A, B (그 아래와 기타·색 미확인은 C)
TIER_NAMES = ["S", "A", "B", "C"]


def id_rank(cid):
    m = re.match(r"^([A-Z]+)(\d*)-(\d+)", cid)
    if not m:
        return 0
    return (int(m.group(2)) if m.group(1) == "BT" and m.group(2) else 0) * 1000 + int(m.group(3))


def build_tiers(decks, raw, arch, arch_desc, guides, notes, season=1):
    """마스터 달성 덱을 계열·색으로 묶어 티어를 매긴다 (아티팩트 티어표와 같은 규칙)."""
    other = len(arch) - 1
    groups = {}
    for i, d in enumerate(decks):
        if d["rank"] != "마스터" or d["season"] != season:
            continue
        a = d["archetypeId"]
        color = d["color"] or "확인 안 됨"
        key = f"{other}|-" if a == other else f"{a}|{color}"
        g = groups.setdefault(key, {"key": key, "archetypeId": a, "color": "확인 안 됨" if a == other else color, "decks": []})
        g["decks"].append(i)
    out = []
    for g in groups.values():
        n = len(g["decks"])
        a, color = g["archetypeId"], g["color"]
        if a == other or color == "확인 안 됨" or n < TIER_TH[2]:
            tier = "C"
        else:
            tier = "S" if n >= TIER_TH[0] else "A" if n >= TIER_TH[1] else "B"
        names = {}
        for i in g["decks"]:
            names[decks[i]["name"]] = names.get(decks[i]["name"], 0) + 1
        lists = [decks[i]["list"] for i in g["decks"] if decks[i]["list"]]
        stat = {}
        for lst in lists:
            for x in lst:
                o = stat.setdefault(x["id"], {"id": x["id"], "decks": 0, "sum": 0})
                o["decks"] += 1
                o["sum"] += x["count"]
        cards = sorted(({"id": o["id"], "rate": round(o["decks"] / len(lists), 3), "avg": round(o["sum"] / o["decks"], 2)}
                        for o in stat.values()), key=lambda c: (-c["rate"], -c["avg"], c["id"]))
        mons = [c for c in cards if raw.get(c["id"], {}).get("t") == "digimon" and c["rate"] >= 0.5]
        gname = max(names.items(), key=lambda kv: (kv[1], -len(kv[0])))[0]
        named = [c for c in mons if (raw[c["id"]].get("ko") or "") and raw[c["id"]]["ko"].split(":")[0] in gname]
        key_card = named[:1] or sorted(mons, key=lambda c: (-min(raw[c["id"]].get("lv") or 0, 6), -c["rate"]))[:1]
        dates = sorted((decks[i]["date"] for i in g["decks"] if decks[i]["date"]), reverse=True)
        out.append({
            "key": g["key"],
            "tier": tier,
            "name": "기타 · 구성 미확인" if a == other else gname,
            "aliases": [k for k, _ in sorted(names.items(), key=lambda kv: -kv[1])][1:6] if a != other else [],
            "archetypeId": a,
            "archetype": arch[a],
            "color": color,
            "count": n,
            "listCount": len(lists),
            "latest": dates[0] if dates else None,
            "keyCard": key_card[0]["id"] if key_card else None,
            "cards": cards[:30],
            "decks": sorted(g["decks"], key=lambda i: decks[i]["date"] or "", reverse=True),
            "guide": guides.get(g["key"]),
            "note": notes.get(g["key"]) or notes.get(f"{a}|*"),
        })
    out.sort(key=lambda g: (TIER_NAMES.index(g["tier"]), -g["count"], g["key"]))
    all_dates = [d["date"] for d in decks if d["date"] and d["season"] == season]
    return {
        "season": season,
        "asOf": max(all_dates) if all_dates else None,
        "masterDecks": sum(1 for d in decks if d["rank"] == "마스터" and d["season"] == season),
        "thresholds": {"S": TIER_TH[0], "A": TIER_TH[1], "B": TIER_TH[2]},
        "archetypes": [{"name": n, "desc": d} for n, d in zip(arch, arch_desc)],
        "groups": out,
    }


def update_history(out, tiers):
    """이전 tiers.json 과 비교해 티어가 바뀐 묶음을 tier-history.json 에 쌓는다."""
    hist_path = out / "tier-history.json"
    history = json.loads(hist_path.read_text(encoding="utf-8")) if hist_path.exists() else []
    prev_path = out / "tiers.json"
    today = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).strftime("%Y-%m-%d")
    if not prev_path.exists():
        if not history:
            history.append({"date": today, "start": len(tiers["groups"]), "changes": []})
            hist_path.write_text(json.dumps(history, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        return
    prev_data = json.loads(prev_path.read_text(encoding="utf-8"))
    if prev_data.get("season", 1) != tiers["season"]:
        # 새 시즌은 지난 시즌과 비교하지 않고 새로 기록을 시작한다
        history.append({"date": today, "season": tiers["season"], "start": len(tiers["groups"]), "changes": []})
        hist_path.write_text(json.dumps(history, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        return
    prev = {g["key"]: g for g in prev_data.get("groups", [])}
    changes = []
    for g in tiers["groups"]:
        p = prev.get(g["key"])
        if p is None:
            changes.append({"key": g["key"], "name": g["name"], "color": g["color"], "from": None, "to": g["tier"]})
        elif p["tier"] != g["tier"]:
            changes.append({"key": g["key"], "name": g["name"], "color": g["color"], "from": p["tier"], "to": g["tier"]})
    keys = {g["key"] for g in tiers["groups"]}
    for k, p in prev.items():
        if k not in keys:
            changes.append({"key": k, "name": p["name"], "color": p["color"], "from": p["tier"], "to": None})
    if not changes:
        return
    if history and history[-1]["date"] == today and history[-1].get("season", 1) == tiers["season"] and not history[-1].get("start"):
        history[-1]["changes"].extend(changes)
    else:
        history.append({"date": today, "season": tiers["season"], "changes": changes})
    hist_path.write_text(json.dumps(history, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def load_jsonl(path):
    """db_list 결과를 한 줄에 {"id": ..., "data": {...}} 로 저장한 파일을 읽는다."""
    if not path or not Path(path).exists():
        return {}
    docs = {}
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line:
            doc = json.loads(line)
            docs[doc["id"]] = doc["data"]
    return docs


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("html", help="아티팩트 index.html")
    ap.add_argument("out", nargs="?", default="data", help="출력 폴더")
    ap.add_argument("--db", help="아티팩트 DB 덤프 폴더 (decks.jsonl, cards.jsonl)")
    args = ap.parse_args()

    html = Path(args.html).read_text(encoding="utf-8")
    out = Path(args.out)
    D = read_const(html, "D")
    arch = read_const(html, "ARCH")
    arch_desc = read_const(html, "ARCH_DESC")
    dates = read_const(html, "DATES")
    db_cards = load_jsonl(args.db and Path(args.db) / "cards.jsonl")
    db_decks = load_jsonl(args.db and Path(args.db) / "decks.jsonl")

    # DB의 카드 보완분을 페이지 내장 데이터 위에 덮어쓴다 (일일 동기화가 DB에만 쓰기 때문)
    raw = {cid: dict(c) for cid, c in D["cards"].items()}
    effs = dict(D["eff"])
    g8 = dict(D["g8"])
    for cid, d in db_cards.items():
        c = raw.setdefault(cid, {"t": "?"})
        for k in ("ko", "ja", "en", "col", "t", "lv"):
            if d.get(k) not in (None, ""):
                c[k] = d[k]
        if d.get("eff"):
            effs[cid] = d["eff"]
        if d.get("g8"):
            g8[cid] = d["g8"]

    cards = []
    for cid in sorted(raw, key=lambda k: (re.sub(r"\d+$", "", k), k)):
        c = raw[cid]
        eff = effs.get(cid)
        cards.append({
            "id": cid,
            "name": {"ko": c.get("ko") or D["names"].get(cid) or "", "ja": c.get("ja"), "en": c.get("en")},
            "color": c.get("col"),
            "colorKo": COLOR_KO.get(c.get("col")),
            "type": None if c.get("t") == "?" else c.get("t"),
            "typeKo": TYPE_KO.get(c.get("t")),
            "level": c.get("lv"),
            "form": FORM_KO.get(c.get("form"), c.get("form")),
            "playCost": c.get("pc"),
            "evoCost": c.get("ec"),
            "dp": c.get("dp"),
            "rarity": c.get("r"),
            "pack": c.get("pk"),
            "effect": [s.strip() for s in eff.split(" ¶ ")] if eff else [],
            "links": {
                "game8": f"https://game8.jp/digimonalysion/{g8[cid]}" if g8.get(cid) else None,
                "cardnexus": f"https://cardnexus.app/digimon/cards/{cid}",
                "image": f"https://cardnexus.app/digimon-cards/small/{cid}.webp?v=en",
            },
        })

    def deck(a, name, author, src, color, note, rank, lst, date=None, season=1):
        return {
            "name": name,
            "archetype": arch[a] if isinstance(a, int) and 0 <= a < len(arch) else None,
            "archetypeId": a if isinstance(a, int) and 0 <= a < len(arch) else len(arch) - 1,
            "color": color,
            "rank": rank,
            "season": season,
            "author": author,
            "date": date or dates.get(src) or x_date(src),
            "source": src_url(src),
            "note": note or None,
            "list": [{"id": i, "count": n} for i, n in lst] if lst else None,
            "_key": (src, author, season),
        }

    decks = []
    for r in D["rows"]:
        a, name, author, src, color, sub, note, cn, rank = r
        decks.append(deck(a, name, author, src, color, note, rank, D["decks"].get(cn) if cn else None))
    index = {d["_key"]: i for i, d in enumerate(decks)}
    for d in sorted(db_decks.values(), key=lambda d: d.get("addedAt") or ""):
        lst = [(x["id"], x["n"]) for x in d.get("list") or []]
        new = deck(d.get("a"), d.get("deck"), d.get("author"), d.get("src", ""), d.get("color"), d.get("note"),
                   d.get("rank"), lst, d.get("date") or (d.get("addedAt") or "")[:10] or None,
                   d.get("season") or 1)
        key = new["_key"]
        if key in index:
            old = decks[index[key]]
            if not new["list"]:
                new["list"] = old["list"]
            new["date"] = old["date"] or new["date"]
            decks[index[key]] = new
        else:
            index[key] = len(decks)
            decks.append(new)
    for d in decks:
        del d["_key"]

    try:
        guides = read_const(html, "OPS")
    except Exception:
        guides = {}
    try:
        notes = read_const(html, "G8")
    except Exception:
        notes = {}
    # 시즌마다 따로 집계한다. tiers.json 은 현재(가장 최근) 시즌, 지난 시즌은 tiers-s<번호>.json
    seasons = sorted({d["season"] for d in decks})
    for s in seasons[:-1]:
        # 운영법과 Game8 설명은 시즌1 환경 기준이라 시즌1에만 붙인다
        past = build_tiers(decks, raw, arch, arch_desc, guides if s == 1 else {}, notes if s == 1 else {}, s)
        (out / f"tiers-s{s}.json").write_text(json.dumps(past, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    cur = seasons[-1]
    tiers = build_tiers(decks, raw, arch, arch_desc, guides if cur == 1 else {}, notes if cur == 1 else {}, cur)
    tiers["pastSeasons"] = seasons[:-1][::-1]
    update_history(out, tiers)

    out.mkdir(parents=True, exist_ok=True)
    (out / "cards.json").write_text(json.dumps(cards, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    (out / "decks.json").write_text(json.dumps({
        "archetypes": [{"name": n, "desc": d} for n, d in zip(arch, arch_desc)],
        "decks": decks,
    }, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    (out / "tiers.json").write_text(json.dumps(tiers, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"tiers: season {cur}, {len(tiers['groups'])} groups, {tiers['masterDecks']} master decks (as of {tiers['asOf']})")
    print(f"cards: {len(cards)} (with effect: {sum(1 for c in cards if c['effect'])}), "
          f"decks: {len(decks)} (with list: {sum(1 for d in decks if d['list'])}), "
          f"db: {len(db_cards)} cards / {len(db_decks)} decks")


if __name__ == "__main__":
    main()
