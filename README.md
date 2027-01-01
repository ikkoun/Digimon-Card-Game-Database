# Digimon-Card-Game-Database
디지몬 알리시온 카드게임 저장소

디지몬 알리시온 카드를 JSON으로 모으고, 그 데이터로 검색하는 정적 웹 페이지예요.

## 구성

| 경로 | 내용 |
| --- | --- |
| `index.html`, `assets/` | 검색 웹 페이지 (빌드 없이 그대로 열림) |
| `data/cards.json` | 카드 409장: 이름(한·일·영), 색, 종류, 레벨, 코스트, DP, 레어도, 수록 팩, 효과(한국어 번역), 링크 |
| `data/decks.json` | 마스터·다이아 덱: 계열, 색, 랭크, 플레이어, 게시일, 원문 링크, 덱 리스트 |
| `data/tiers.json` | 현재 시즌의 마스터 달성 덱을 계열·색으로 묶은 티어(S/A/B/C), 채용률, 운영법 |
| `data/tiers-s1.json` | 끝난 시즌1의 티어 (시즌이 바뀌면 `tiers-s<번호>.json`으로 남음) |
| `data/tier-history.json` | 일일 갱신 때 티어가 바뀐 기록 |
| `data/db/*.jsonl` | 아티팩트 DB 덤프 (일일 갱신이 채움) |
| `scripts/extract_from_artifact.py` | Claude 아티팩트 「알리시온 마스터 덱 티어」 HTML에서 위 JSON을 다시 뽑는 스크립트 |

## 페이지 기능

- **티어표**: 마스터 달성 보고 수로 나눈 S/A/B/C 티어, 색 필터, 티어 변동 기록. 덱을 누르면 운영법·채용률 높은 카드·대표 레시피·달성 덱 목록 시트가 열려요.
- **최신 마스터 덱**: 기간·색·계열 필터, 덱 이름·플레이어·들어간 카드로 검색, 덱 리스트 보기
- **계열 가이드**: 7계열 설명과 계열별 덱 묶음
- **카드 검색**: 이름·번호·효과 검색, 색·종류 빠른 필터, 레벨·팩·코스트·정렬 상세 필터, 카드 상세(효과, 주로 쓰는 덱)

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
- 덱 정보는 X, 디시인사이드(디지몬 TCG·젬몬 갤러리), Card Nexus 등에 공개된 글을 모은 거예요.
- 카드 이미지와 명칭의 권리는 각 권리자에게 있어요.
