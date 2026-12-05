# Digimon-Card-Game-Database
디지몬 알리시온 카드게임 저장소

디지몬 알리시온 카드를 JSON으로 모으고, 그 데이터로 검색하는 정적 웹 페이지예요.

## 구성

| 경로 | 내용 |
| --- | --- |
| `index.html`, `assets/` | 검색 웹 페이지 (빌드 없이 그대로 열림) |
| `data/cards.json` | 카드 409장: 이름(한·일·영), 색, 종류, 레벨, 코스트, DP, 레어도, 수록 팩, 효과(한국어 번역), 링크 |
| `data/decks.json` | 마스터 덱 242개: 계열, 색, 랭크, 플레이어, 게시일, 원문 링크, 덱 리스트(181개) |
| `scripts/extract_from_artifact.py` | Claude 아티팩트 「알리시온 마스터 덱 티어」 HTML에서 위 JSON을 다시 뽑는 스크립트 |

## 페이지 기능

- **카드 검색**: 이름·카드 번호·효과 문구 검색, 색·종류·레벨·팩·코스트 필터, 마스터 덱 채용 수 정렬
- **카드 상세**: 스탯, 효과, 이 카드를 쓴 마스터 덱 목록
- **마스터 덱**: 계열·색·랭크 필터, 덱 이름·플레이어·들어간 카드로 검색, 덱 리스트 펼쳐 보기

## 로컬에서 보기

JSON을 `fetch`로 읽기 때문에 파일을 더블클릭하면 데이터가 안 보여요. 저장소 폴더에서 아래처럼 띄워 주세요.

```bash
python -m http.server 8000
# http://localhost:8000 접속
```

## GitHub Pages로 공개하기

저장소 **Settings → Pages**에서 Source를 `Deploy from a branch`, 브랜치를 `main` / `(root)`로 고르면 `https://ikkoun.github.io/Digimon-Card-Game-Database/` 에서 열려요.

## 데이터 갱신

아티팩트 HTML과 아티팩트 DB 덤프(`data/db/decks.jsonl`, `data/db/cards.jsonl`)로 `data/`를 새로 만들어요.
DB 덤프는 한 줄에 `{"id": ..., "data": {...}}` 형식이에요. 아티팩트의 일일 동기화는 새 덱과 카드 효과를 DB에만 쓰기 때문에 DB 덤프까지 합쳐야 최신 상태가 돼요.

```bash
python scripts/extract_from_artifact.py path/to/index.html data --db data/db
```

매일 오후 6시 40분(KST)에 예약 작업이 아티팩트를 읽어 이 과정을 돌리고, 바뀐 게 있으면 PR을 만들어 `main`에 머지해요.

## 데이터 출처와 주의

- 카드 효과는 일본어 원문(Game8)을 한국어로 옮긴 번역이라 공식 한국어 표기와 다를 수 있어요.
- 카드 이미지는 Card Nexus에서 불러와요.
- 덱 정보는 X, 디시인사이드, Card Nexus 등에 공개된 글을 모은 거예요.
- 카드 이미지와 명칭의 권리는 각 권리자에게 있어요.
