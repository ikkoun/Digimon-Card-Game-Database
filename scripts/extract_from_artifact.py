"""Claude 아티팩트 '알리시온 마스터 덱 티어'의 HTML에서 카드·덱 데이터를 뽑아 data/*.json 으로 저장한다.

사용법: python scripts/extract_from_artifact.py <아티팩트 index.html> [출력 폴더=data]
"""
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


def main():
    html = Path(sys.argv[1]).read_text(encoding="utf-8")
    out = Path(sys.argv[2] if len(sys.argv) > 2 else "data")
    D = read_const(html, "D")
    arch = read_const(html, "ARCH")
    arch_desc = read_const(html, "ARCH_DESC")
    dates = read_const(html, "DATES")

    cards = []
    for cid in sorted(D["cards"], key=lambda k: (re.sub(r"\d+$", "", k), k)):
        c = D["cards"][cid]
        eff = D["eff"].get(cid)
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
                "game8": f"https://game8.jp/digimonalysion/{D['g8'][cid]}" if cid in D["g8"] else None,
                "cardnexus": f"https://cardnexus.app/digimon/cards/{cid}",
                "image": f"https://cardnexus.app/digimon-cards/small/{cid}.webp?v=en",
            },
        })

    decks = []
    for r in D["rows"]:
        a, name, author, src, color, sub, note, cn, rank = r
        lst = D["decks"].get(cn) if cn else None
        decks.append({
            "name": name,
            "archetype": arch[a] if 0 <= a < len(arch) else None,
            "color": color,
            "rank": rank,
            "author": author,
            "date": dates.get(src) or x_date(src),
            "source": src_url(src),
            "note": note or None,
            "list": [{"id": i, "count": n} for i, n in lst] if lst else None,
        })

    out.mkdir(parents=True, exist_ok=True)
    (out / "cards.json").write_text(json.dumps(cards, ensure_ascii=False, indent=1), encoding="utf-8")
    (out / "decks.json").write_text(json.dumps({
        "archetypes": [{"name": n, "desc": d} for n, d in zip(arch, arch_desc)],
        "decks": decks,
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"cards: {len(cards)}, decks: {len(decks)} (with list: {sum(1 for d in decks if d['list'])})")


if __name__ == "__main__":
    main()
