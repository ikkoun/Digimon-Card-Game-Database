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
        end = src.index("];", i) + 1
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
    if t == "CN":
        return f"https://cardnexus.app/ja/digimon/decks/{v}"
    if t == "WEB" and v.startswith("https://"):
        return v
    if t == "YT":
        return f"https://www.youtube.com/watch?v={v}"
    return None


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

    def deck(a, name, author, src, color, note, rank, lst, date=None):
        return {
            "name": name,
            "archetype": arch[a] if isinstance(a, int) and 0 <= a < len(arch) else None,
            "color": color,
            "rank": rank,
            "author": author,
            "date": date or dates.get(src) or x_date(src),
            "source": src_url(src),
            "note": note or None,
            "list": [{"id": i, "count": n} for i, n in lst] if lst else None,
            "_key": (src, author),
        }

    decks = []
    for r in D["rows"]:
        a, name, author, src, color, sub, note, cn, rank = r
        decks.append(deck(a, name, author, src, color, note, rank, D["decks"].get(cn) if cn else None))
    index = {d["_key"]: i for i, d in enumerate(decks)}
    for d in sorted(db_decks.values(), key=lambda d: d.get("addedAt") or ""):
        lst = [(x["id"], x["n"]) for x in d.get("list") or []]
        new = deck(d.get("a"), d.get("deck"), d.get("author"), d.get("src", ""), d.get("color"), d.get("note"),
                   d.get("rank"), lst, d.get("date") or (d.get("addedAt") or "")[:10] or None)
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

    out.mkdir(parents=True, exist_ok=True)
    (out / "cards.json").write_text(json.dumps(cards, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    (out / "decks.json").write_text(json.dumps({
        "archetypes": [{"name": n, "desc": d} for n, d in zip(arch, arch_desc)],
        "decks": decks,
    }, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"cards: {len(cards)} (with effect: {sum(1 for c in cards if c['effect'])}), "
          f"decks: {len(decks)} (with list: {sum(1 for d in decks if d['list'])}), "
          f"db: {len(db_cards)} cards / {len(db_decks)} decks")


if __name__ == "__main__":
    main()
