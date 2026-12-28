# 영화상 리스트 검수 기록

2026년 12월 28일 한국 시간 기준으로 [기존 대표 목록](../apps/web/src/data/film-lists/awards.json)과
[부문별 자료](../apps/web/src/data/film-lists/categories/)에 장편 수상작을 등록했다.
같은 영화가 여러 상을 받으면 각 목록에 한 번씩 들어간다.
수상 연도(`awardYear`)와 영화의 최초 공개 연도(`year`)는 다를 수 있다.
예를 들어 〈기생충〉은 영화 ID `496243`으로 2019년 칸, 2020년 아카데미 목록에 들어간다.

| 목록 | 시상 연도 | 수록 편수 | 최근 회차 확인 |
| --- | --- | ---: | --- |
| 아카데미 작품상 | 1929–2026 | 98 | [제98회 시상식](https://www.oscars.org/oscars/ceremonies/2026) |
| 칸 황금종려상 | 1955–2026 | 79 | [제79회 영화제](https://www.festival-cannes.com/en/press/press-releases/the-79th-festival-de-cannes-winners-list/) |
| 베니스 황금사자상 | 1949–2026 | 70 | [제83회 영화제](https://www.labiennale.org/en/news/official-awards-83rd-venice-international-film-festival) |
| 베를린 황금곰상 | 1951–2026 | 86 | [제76회 수상 결과 4쪽](https://www.berlinale.de/media/download/preise-jurys/berlinale-preise-2026.pdf#page=4) |
| 청룡영화상 최우수작품상 | 1963–2026 | 47 | [제47회 시상식](https://www.blueaward.co.kr/bbs/board.php?bo_table=blue_2021_awards&history_no=47) |
| 백상예술대상 영화부문 작품상 | 1965–2026 | 63 | [백상예술대상 수상 기록](https://www.baeksangawards.co.kr/ko/winners) |
| 골든글로브 드라마 작품상 | 1952–2026 | 75 | [공식 후보·수상 기록](https://goldenglobes.com/nominations/2026/) |
| 영국 아카데미 작품상 | 1949–2026 | 80 | [BAFTA 영화상](https://www.bafta.org/awards/film/?award-year=2026) |
| 일본 아카데미 작품상 | 1978–2026 | 49 | [제49회 시상식](https://www.japan-academy-prize.jp/prizes/list/49) |
| 부일영화상 최우수작품상 | 1958–2026 | 35 | [제35회 기록](https://builfilm.busan.com/history/35) |
| 애니 어워즈 장편 애니메이션상 | 1992–2026 | 34 | [제53회 프로그램](https://cdn.program-books.annieawards.org/53rd-Annie_Awards_Program_Book.pdf#page=59) |
| 선댄스 미국 극영화 심사위원대상 | 1985–2026 | 45 | [수상작 발표](https://www.sundance.org/blogs/2026-sundance-film-festival-announces-award-winners/) |
| 부산국제영화제 부산 어워드 대상 | 2025–2026 | 2 | [경쟁 부문](https://www.biff.kr/kor/addon/10000001/page.asp?page_num=10778) |
| 부천국제판타스틱영화제 부천 초이스 장편 작품상 | 1997–2026 | 30 | [수상작 기록](https://www.bifan.kr/bifan/history_jury.asp?sc_year=2026) |

## 영화상 안에서 고르는 부문

영화 시상식 8개와 영화제 6개를 나눠 보여 준다. 대표 부문 14개와 추가 부문 51개로 총 65개 목록을 제공한다.
둘러보기 카드에는 대표 부문의
관람률이 표시된다. 작품상 목록과 북마크의 기존 ID는 유지한다. 다른 부문은
`oscars-adapted`처럼 각각 다른 ID로 저장하고 그 부문에서 수상한 영화만 관람률에 포함한다.

### 기존 영화상 6개의 추가 부문

| 영화상 | 추가 부문 | 부문별 시상 회차 합계 | 연결한 수상작 | 후보 또는 경쟁작 명단이 있는 회차 |
| --- | --- | ---: | ---: | ---: |
| [아카데미](https://www.oscars.org/oscars/ceremonies/2026) | 감독상, 각본상, 각색상, 국제장편영화상, 장편애니메이션상 | 384 | 385 | 376 |
| [청룡영화상](https://www.blueaward.co.kr/bbs/board.php?bo_table=blue_2021_awards&history_no=44) | 감독상, 각본상, 신인감독상 | 126 | 128 | 94 |
| [백상예술대상 영화부문](https://www.baeksangawards.co.kr/ko/winners) | 감독상, 각본상, 신인감독상 | 160 | 160 | 76 |
| [칸 영화제](https://www.festival-cannes.com/en/press/press-releases/the-79th-festival-de-cannes-winners-list/) | 감독상, 각본상, 그랑프리, 심사위원상 | 228 | 272 | 217 |
| [베니스 영화제](https://www.labiennale.org/en/news/official-awards-83rd-venice-international-film-festival) | 감독상, 각본상, 심사위원대상, 심사위원특별상 | 147 | 161 | 144 |
| [베를린 영화제](https://www.berlinale.de/media/download/preise-jurys/berlinale-preise-2026.pdf#page=4) | 감독상, 각본상, 심사위원대상, 심사위원상 | 155 | 168 | 155 |
| 합계 | 23개 부문 | 1,200 | 1,274 | 1,062 |

[부문별 데이터](../apps/web/src/data/film-lists/categories/)에는 영화 ID와 제목, 공개 연도, 포스터 경로와
수상 여부를 기록한다. 각 회차의 `source`에서 수상 기록을 확인할 수 있다. 인물 정보는 수록하지 않는다.

- 아카데미는 [DLu의 회차별 자료](https://github.com/DLu/oscar_data)와 아카데미의 기록을 대조했다.
  제1회 감독상은 코미디와 드라마 부문의 수상작을 함께 수록했다. 국제장편영화상은 외국어영화 특별상과
  명예상을 포함하며 [초기 8회](https://www.oscars.org/sites/oscars/files/93aa_presentation_history.pdf#page=3)는 수상작만 제공한다.
- 청룡과 백상은 회차별 발표와 시상 기록을 사용했다. 과거 기록 중 영화 ID가 불명확한
  [17건](../apps/web/src/data/film-lists/categories/unlinked-winners.json)은 별도로 제목과 출처만 표시한다.
  이 중 청룡의 1965·1969·1971·1973년 신인감독상은 특별상으로 시상했다.
- 칸, 베니스, 베를린은 장편 본경쟁 명단을 공유하며, 선택한 부문의 수상작과 공동수상작에만 표시한다.
  본경쟁 명단 수록 기간 전 칸과 베니스의 14건은 수상작만 제공한다. 베니스는 구 황금오젤라상 중
  해당 부문이 확인된 각본상과 감독상을 포함한다.
- 위 부문의 포스터 경로가 없는 6건은 기본 이미지로 표시한다. 동명 작품은 공개 연도와 영화 ID를 대조한다.

### 새로 추가한 시상식과 영화제 8개

아래는 대표 부문을 포함한 수치다. 한 회차에 공동 수상한 영화도 각각 센다.
명단이 있는 회차는 수상작 외에 후보작 또는 경쟁작을 한 편 이상 확인한 경우다.

| 영화상 | 수록 부문 | 부문별 시상 회차 합계 | 연결한 수상작 | 명단이 있는 회차 |
| --- | --- | ---: | ---: | ---: |
| 골든글로브 | 드라마 작품, 뮤지컬·코미디 작품, 감독, 각본, 애니메이션, 비영어권 영화 | 355 | 355 | 343 |
| 영국 아카데미 | 작품, 영국영화, 감독, 각본, 각색 | 275 | 278 | 274 |
| 일본 아카데미 | 작품, 감독, 각본, 애니메이션 작품 | 167 | 173 | 167 |
| 부일영화상 | 최우수작품, 감독, 각본 | 88 | 88 | 41 |
| 애니 어워즈 | 장편 애니메이션, 독립 장편 애니메이션 | 45 | 45 | 45 |
| 선댄스 | 미국과 월드의 극영화·다큐멘터리별 심사위원대상과 관객상 | 119 | 122 | 97 |
| 부산국제영화제 | 부산 어워드 대상, 감독, 심사위원 특별, 뉴 커런츠 | 37 | 59 | 35 |
| 부천국제판타스틱영화제 | 장편 작품, 감독, 심사위원 특별, 관객 | 112 | 112 | 112 |
| 합계 | 36개 부문 | 1,198 | 1,232 | 1,114 |

- 골든글로브의 드라마 작품상과 뮤지컬·코미디 작품상은 후보 명단이 다르다. 부문마다 수록 시작 시점도 다르다.
  뮤지컬·코미디 작품상은 1964년부터, BAFTA 각본상과 각색상은 1984년부터 수록했다.
- 일본은 최우수상에 수상 표시를 하고 우수상 작품도 함께 제공한다. 제1회 감독·각본상의 시리즈 단위 기록은 개별 영화로 확인된 작품만 연결했다.
- 부일영화상은 재개 전 회차를 포함한다. 작품상 후보는 2008년, 2013~2014년, 2016~2026년에 확인했다.
  [1970년 감독상 〈잊혀진 여인〉](https://builfilm.busan.com/history/13)은 영화 ID를 확인하지 못해 출처와 제목을 별도로 표시한다.
- 애니 어워즈는 [시상식 개최 연도](https://en.wikipedia.org/wiki/List_of_Annie_Awards_ceremonies)를 기준으로 한다.
  2001년 다음 회차는 2003년에 열렸다. [장편](https://en.wikipedia.org/wiki/Annie_Award_for_Best_Animated_Feature)과
  [독립 장편](https://en.wikipedia.org/wiki/Annie_Award_for_Best_Animated_Feature_%E2%80%93_Independent)을 구분한다.
- 선댄스의 미국 극영화 심사위원대상은 1985년부터, 경쟁 명단은 2007년부터 수록했다.
  [1995년 당시 보도](https://www.deseret.com/1995/1/29/19156023/sundance-shines-spotlight-on-winners/)에 따라 해당 연도 대상은 한 편으로 정리했다.
  나머지 7개 부문은 2016년부터다. [공식 결과](https://www.sundance.org/blogs/2025-sundance-film-festival-award-winners-announced/)와
  연도별 상영 목록을 대조했다. 일부 초기 월드 다큐멘터리 경쟁 명단에는 발표 이후 추가된 작품이 빠졌을 수 있다.
- 부산은 2025년 신설된 경쟁 부문과 1996년부터 이어진 뉴 커런츠상을 구분한다. 2025·2026년 뉴 커런츠는 별도 명단을 확인하지 못해 수상작만 표시한다.
  부산·부천의 과거 경쟁작 중 영화 ID가 없는 10편은 제목만 표시한다.
- 각 JSON의 첫 부문이 둘러보기 카드의 기준이다. 같은 경쟁작 중에서 다른 수상작을 뽑는 부문은
  `sharedCompetitionId`로 명단을 공유하고 해당 부문의 수상작만 기록한다. 명단을 보여 줄 때 선택한 부문의 수상 표시를 적용한다.
  작품 식별에는 기존 영화 색인과 [공개 TMDB 메타데이터](https://www.kaggle.com/datasets/asaniczka/tmdb-movies-dataset-2023-930k-movies)를 대조했다.

## 대표 부문 수록 범위

- **아카데미**는 작품상의 옛 명칭도 포함한다. 1930년에는 두 번 시상했고 1933년에는 시상식이 없었다.
  〈서부 전선 이상 없다〉의 중복 수상 행은 한 건으로 정리했다.
- **칸**은 [황금종려상을 처음 수여한 1955년](https://www.festival-cannes.com/en/the-festival/the-palme-d-or/)부터
  장편 경쟁 최고상만 모았다. 1964–1974년에 이 상을 그랑프리로 부른 기간도 포함한다.
  1968년과 2020년에는 수상작이 없다. [1992년 〈최선의 의도〉](https://www.festival-cannes.com/en/retrospective/1992/palmares/)를
  보완하고 1973년 〈허수아비〉와 〈하수인〉을 함께 수록했다.
- **베니스**는 1949년부터 장편 경쟁 최고상을 대상으로 한다. 1953년, 1956년, 1969–1979년은 비워 둔다.
  [영화제 연혁](https://www.labiennale.org/en/history-venice-film-festival)과 수상 기록을 대조해
  〈알제리 전투〉의 수상 연도를 1966년으로 고치고 1992년 〈귀주 이야기〉, 2016년 〈떠나간 여인〉,
  [2019년 〈조커〉](https://www.labiennale.org/en/news/official-awards-76th-venice-film-festival) 등을 반영했다.
- **베를린**은 첫해 부문별 장편 수상작인 [〈신데렐라〉](https://www.berlinale.de/en/2015/programme/201508077.html) 등을 포함한다.
  1970년은 시상하지 않았다. [1983년](https://www.berlinale.de/en/archive/awards-juries/awards.html/y%3D1983/o%3Ddesc/p%3D1/rp%3D40)과
  2002년 등 공동수상을 유지하고 단편상, 공로상, 별도 경쟁 부문은 제외했다.
  자료 간 차이가 있는 2009년은 [베를린 공식 발표](https://www.berlinale.de/media/download/preise-jurys/59_ifb_awards.pdf#page=2)에 따라
  〈밀크 오브 소로우〉를 수록했다.

- **청룡영화상**은 [역대 시상식 기록](https://www.blueaward.co.kr/bbs/board.php?bo_table=blue_2021_awards)과 [부문별 연표](https://en.wikipedia.org/wiki/Blue_Dragon_Film_Award_for_Best_Film)를 대조했다. 1968년과 1974~1989년은 시상 기록이 없다. 연기된 제41회는 2020년 작품 기준으로 정리했다. 제1~10회는 전체 후보 명단을 확인하지 못해 수상작만 담았다.
- **백상예술대상**은 영화부문 작품상을 다룬다. 1994년 제30회 공동 수상작 두 편을 모두 포함했다. [부문별 연표](https://en.wikipedia.org/wiki/Baeksang_Arts_Award_for_Best_Film)에서 후보 명단을 확인할 수 있는 2005년부터 후보도 수록했다. 그 이전 40개 회차는 수상작만 확인했다.

## 후보와 경쟁작

기본 화면에서 수상 연도와 제목을 함께 표시한다. 개봉 연도가 수상 연도와 다르면 제목 옆에 개봉 연도를 붙인다.
연대 필터의 기준은 시상 연도이며 같은 해에 두 편 이상이 수상한 경우도 유지한다.

[기존 대표 부문 6개의 회차별 명단](../apps/web/src/data/film-lists/competitions.json)에는 수상작도 포함한다. 수상작을 먼저 보여 주고, 공동 수상작은 모두 수상으로 표시한다. 경쟁 영화와 수상하지 못한 후보를 관람해도 수상작 리스트의 진행률과 추천에는 영향을 주지 않는다.

| 부문 | 후보를 확인한 회차 수 | 수상작 포함 출품 건수 | 초기 회차 근거 |
| --- | ---: | ---: | --- |
| 아카데미 작품상 | 98 | 621 | [제1회](https://www.oscars.org/oscars/ceremonies/1929) |
| 칸 장편 본경쟁 | 70 | 1,611 | [영화제 회고록](https://www.festival-cannes.com/en/retrospective/1955/) |
| 베니스 장편 본경쟁 | 65 | 1,370 | [비엔날레 연감](https://asac.labiennale.org/attivita/cinema/annali?anno=1949) |
| 베를린 장편 본경쟁 | 75 | 1,579 | [공식 기록 범위](https://www.berlinale.de/en/archive/archive-overview/archive-contents.html) |
| 청룡 최우수작품상 | 37 | 184 | [제11회](https://www.blueaward.co.kr/bbs/board.php?bo_table=blue_2021_awards&history_no=11) |
| 백상 영화부문 작품상 | 22 | 108 | [제41회부터의 부문 기록](https://en.wikipedia.org/wiki/Baeksang_Arts_Award_for_Best_Film) |
| 합계 | 367 | 5,473 | 영화상 간 중복 포함 |

- [아카데미 제2회](https://www.oscars.org/oscars/ceremonies/1930)와 [제3회](https://www.oscars.org/oscars/ceremonies/1931)는 1930년 4월과 11월에 열렸다. 시상 연도와 별도로 `1930-2`, `1930-3`을 키로 사용한다. 공식 사이트의 주소는 시상식 순서에 맞췄다. [DLu/oscar_data](https://github.com/DLu/oscar_data)의 회차와 IMDb ID를 사용해 TMDB의 영화 ID, 한국어 제목, 포스터 경로를 조회했다. [이용 조건](film-list-oscar-license.txt)을 함께 보관한다.
- 베를린은 1982년 이전 공식 아카이브에 전체 경쟁작이 없어 회차별 영문·독문 기록으로 보완했다. 베니스 초기 연감에는 단편과 다른 부문도 있어 출품 부문 및 상영 시간을 대조했다. 초기 회차의 세부 명단은 자료에 따라 차이가 있을 수 있다. 각 회차의 `source`에 근거 링크를 저장했다.
- [칸 2008년 〈체〉](https://www.festival-cannes.com/en/f/che/)는 한 작품으로 출품되고 영화 상세는 1·2부로 나뉘어 두 버튼을 제공한다. 2011년 베니스 〈워리어스 레인보우〉는 TMDB에 등록된 합본판을 연결했다.
- 포스터 경로가 없는 84건에는 기본 이미지를 보여 준다. 1950년 베니스 〈Il numero uno della schiera celeste〉, 1951년 베니스 〈Viaggio in Africa〉, 1985년 베를린 〈Morenga〉는 같은 작품의 TMDB 영화 ID를 확인하지 못해 제목을 남기고 상세 연결을 생략했다. 세 건은 84건에 포함된다.

리스트 상세 응답에는 `competitionKey`만 추가한다. 사용자가 후보작이나 경쟁작 버튼을 눌러야 `GET /api/list-discovery/[id]/competitions/[edition]`에서 공개 명단 한 회차를 받는다. 응답에는 사용자 정보가 없다. 기본 화면에서 수상작만 확인된 회차를 구분하고, 이 경우 후보 버튼을 표시하지 않는다.

### 최근 3개년 확인 내역

| 부문 | 2026년 | 2025년 | 2024년 |
| --- | ---: | ---: | ---: |
| 아카데미 작품상 후보작 | [10편](https://www.oscars.org/oscars/ceremonies/2026) | [10편](https://www.oscars.org/oscars/ceremonies/2025) | [10편](https://www.oscars.org/oscars/ceremonies/2024) |
| 칸 장편 경쟁작 | [22편](https://www.festival-cannes.com/retrospective/2026/) | [22편](https://www.festival-cannes.com/en/press/press-releases/the-films-of-the-official-selection-2025/) | [22편](https://www.festival-cannes.com/en/retrospective/2024/) |
| 베니스 장편 경쟁작 | [21편](https://www.labiennale.org/en/cinema/2026/venezia-83-competition) | [21편](https://www.labiennale.org/en/cinema/2025/venezia-82-competition) | [21편](https://www.labiennale.org/en/cinema/2024/venezia-81-competition) |
| 베를린 장편 경쟁작 | [22편](https://www.berlinale.de/media/download/presse/dossier/pressedossier-2026.pdf#page=6) | [19편](https://www.berlinale.de/media/download/presse/dossier/pressedossier-2025.pdf#page=6) | [20편](https://www.berlinale.de/media/download/presse/dossier/pressedossier-2024.pdf#page=6) |

같은 제목의 영화를 구분하기 위해 감독과 TMDB ID를 확인했다.
예를 들어 2025년 아카데미 작품상 후보 〈아임 스틸 히어〉는 월터 살레스 감독의 작품으로 ID가 `1000837`이다.
아카데미의 [2025년 제작자 발표](https://press.oscars.org/news/97th-oscarsr-nominees-determined-animated-feature-film-documentary-feature-film-and-best)와
[ABC의 전체 후보 명단](https://abc.com/news/2e100609-67b5-4a02-bcb3-f1b2ed134da0/category/3590739)을 함께 참고했다.
공식 명단에서 한국어 제목을 확인할 수 없고 국내 표기도 불확실한 작품은 원제를 표시했다.

## 갱신과 검증

1. [Wikidata Query Service](https://query.wikidata.org/)에서 아래 쿼리로 [CC0 구조화 데이터](https://www.wikidata.org/wiki/Wikidata:Licensing)를 조회한다.
   작품에 수상이 직접 연결된 후보만 나오므로 사람에게만 연결된 수상, 다른 영화 유형으로 등록된 작품, 최근 회차가 빠질 수 있다.
2. [한국영상자료원 영화제 수상정보 CSV](https://www.data.go.kr/data/15128336/fileData.do)의 영화제명, 영화제개최년도,
   수상부문, 대표작품명 및 작품명을 대조한다. 이번에 사용한 공개본은 2026년 6월 30일 기준이며
   연간 갱신된다. 수상자별 행이 중복될 수 있고 최신 회차가 빠지기도 하므로 제작자 수를 작품 수로 세지 않는다.
3. 연도가 비어 있거나 두 출처가 다르면 해당 영화제의 발표를 확인한다. 공식 로고, 포스터, 소개 글은 이 데이터에 포함하지 않는다.
   [TMDB 영화 ID](https://www.wikidata.org/wiki/Property:P4947)는 기존 관람 기록과 매칭하도록 문자열로 유지한다.
4. 같은 리스트에 영화 ID가 중복되지 않는지, 최신 수상순인지, 다른 리스트에서 같은 영화에 같은 ID와 공개 연도를 쓰는지 확인한다.
   수상 기록이 추가되면 목록 편수와 검수 기준일도 갱신한다.

## 후보 조회

```sparql
SELECT ?award ?film ?movieId ?title ?englishTitle
       (MIN(YEAR(?releaseDate)) AS ?year) (YEAR(?awarded) AS ?awardYear)
WHERE {
  VALUES ?award { wd:Q102427 wd:Q179808 wd:Q209459 wd:Q154590 }
  ?film wdt:P31 wd:Q11424 ;
        p:P166 ?statement .
  ?statement ps:P166 ?award .
  OPTIONAL { ?statement pq:P585 ?awarded }
  OPTIONAL { ?film wdt:P4947 ?movieId }
  OPTIONAL { ?film wdt:P577 ?releaseDate }
  OPTIONAL { ?film rdfs:label ?title FILTER (LANG(?title) = "ko") }
  OPTIONAL { ?film rdfs:label ?englishTitle FILTER (LANG(?englishTitle) = "en") }
}
GROUP BY ?award ?film ?movieId ?title ?englishTitle ?awarded
ORDER BY ?award DESC(?awardYear)
```
