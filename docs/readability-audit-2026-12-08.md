# 무비모 가독성 점검

점검 기준: 2026-12-08 20:01:59 KST에 복사한 작업 트리. 기준 커밋 `8b70656d266c8359a9fd44c15b592dc199293cac`와 당시 미커밋 변경을 포함한다.

대상 저장소: `/Users/dongdong/workspace/SCENELOG/SCENELOG`.

**읽기 어려운 주된 이유는 과도한 한 줄 압축, 대상이 생략된 이름, 여러 책임의 혼합, 호출부에 드러나지 않는 부수 효과다.** 이름을 길게 만드는 것만으로 해결되지 않는다. 코드를 펼쳐 흐름을 드러내고, 역할에 맞게 이름을 붙인 다음 책임을 분리하는 순서가 적합하다.

아래는 최초 점검 당시의 제안이다. 이후 명명·호출부·압축된 흐름을 정리한 내용과 검증 결과는 [리팩터링 적용 기록](readability-refactor-2026-12-08.md)에 정리했다. 위치는 최초 점검 스냅샷 기준이므로 현재 줄 번호와 다를 수 있다.

## 범위와 근거

- `src`의 TypeScript/TSX **154개 파일, 7,157줄**을 TypeScript 구문 트리와 텍스트로 정적 검사했다.
- 160자를 넘는 줄이 **74개 파일에 550줄** 있다. 최장 줄은 `print-room.tsx:41`의 **1,995자**다. 문자열·주석·타입도 포함하며 길이 자체를 결함으로 판정하지 않았다.
- 중첩 삼항 표현식은 **33개 파일에서 77개 노드**가 탐지됐다. 같은 연쇄 조건을 여러 노드로 셀 수 있으므로 독립된 문제 77건을 뜻하지 않는다.
- 구문 분석 오류는 없었다. 타입 검사·런타임 검증·기능 정상 동작을 뜻하지 않는다.
- 정적 검사 후 메인 화면, 다이어리, 리스트, 그룹, 취향 분석, API, 저장 훅과 모델 등 주요 지점을 직접 읽고 아래 16개 개선 항목으로 묶었다.
- 전체 CSS·SQL·정적 리소스·테스트 구현을 사람이 전부 읽은 점검은 아니다. 테스트 파일과 참조 검색은 후속 변경의 검증 범위를 정하는 데 사용했다.
- 그룹·리스트·친구 기능은 점검 시 다른 작업의 미커밋 변경이 있었다. 현재 작성 중인 코드를 포함한 스냅샷이며, 해당 작업의 완료 품질을 판정하는 보고서는 아니다.

## 우선순위별 점검 결과

우선순위는 가독성 개선 순서이며 보안·장애 심각도가 아니다.

| 순서 | 위치 | 읽기 어려운 이유 | 구체적인 개선 |
| --- | --- | --- | --- |
| 1 | `src/server/groups/repository.ts:8–24` | `c`, `g`, `u`, `r`, `a`가 DB 연결·그룹 ID·사용자 ID·조회 결과·액션을 뜻한다. `member`, `owner`는 명사처럼 보이지만 권한을 검사하고 오류를 던진다. SQL, 검사, 저장이 한 줄에 이어진다. | `client`, `groupId`, `userId`, `membershipResult`, `action`; `requireGroupMember`, `requireGroupOwner`, `runGroupTransaction`, `applyGroupAction`. SQL과 각 단계에 줄바꿈을 둔다. |
| 2 | `src/components/scenelog/cloud-workspace.tsx:92–229` | `SceneLogWorkspace` 하나가 검색, 상세 조회, 기록 저장, 찜, 달력, 여러 탭과 백업을 함께 처리한다. 224줄의 클릭 콜백 안에 사진 수집·JSON 생성·다운로드까지 들어 있다. | 먼저 JSX를 펼치고 `handleBackupDownload`, `handleMovieSelect`를 분리한다. 이후 발견·달력·컬렉션 화면과 관련 상태를 책임별로 나눈다. |
| 3 | `src/components/scenelog/journal-studio.tsx:29–127` | 편집 이력, 아이템 수정, 사진 가져오기, 페이지 넘김, 감상 모드, 전체 화면을 한 컴포넌트에서 관리한다. `start`, `present`, `chrome`, `commit`, `add`, `place`의 의미를 호출부만으로 알기 어렵다. | `spreadStartIndex`, `isPresenting`, `arePlaybackControlsVisible`, `commitJournalChange`, `addItemToActivePage`, `placeItemOnSpread`. 이후 편집 이력·사진 가져오기·감상 재생을 각각 분리한다. |
| 4 | `src/components/scenelog/film-lists.tsx:19–95` | 목록 조회와 선택·삭제·편집·영화 검색이 빽빽하게 붙어 있다. `selected`가 여기서는 리스트 ID, 아래에서는 영화 ID 배열이다. `remove`, `back`, `save`, `move`도 대상을 생략한다. | `selectedListId`, `selectedMovieIds`, `deleteSelectedList`, `returnToListOverview`, `saveFilmList`, `moveListItem`. `FilmListEditor`, `FilmListMoviePicker`의 책임과 타입을 명시한다. |
| 5 | `src/components/social/groups-panel.tsx:16–28` | 여러 상태가 한 줄에 선언된다. `mode`, `query`, `term`, `page`, `act`, `startInvite(true)`는 무엇을 위한 값·동작인지 재해석해야 한다. | `shareType`, `movieSearchInput`, `debouncedMovieSearchQuery`, `movieSearchPage`, `submitGroupAction`; 생성과 초대 UI를 구분하는 옵션 또는 함수로 바꾼다. |
| 6 | `src/lib/api/profile.ts:8–15`, `src/lib/api/achievements.ts:5–13` | `requestProfile`이 `undefined`면 조회, 파일이면 업로드, `null`이면 삭제한다. `requestAchievements`도 `titleId` 유무에 따라 조회/수정을 수행한다. 이름에서 효과가 드러나지 않는다. | 공개 함수는 `fetchOwnProfile`, `uploadProfileAvatar`, `deleteProfileAvatar`, `fetchAchievements`, `equipAchievementTitle`로 구분한다. 인증·요청 코드는 내부 공유가 가능하다. |
| 7 | `src/lib/api/groups.ts:3`, `src/components/social/groups-panel.tsx:27`, `src/components/scenelog/cloud-workspace.tsx:150,212` | `requestGroups(userId, groupId, undefined, undefined, id)`와 `openMovie(movie, undefined, true)`는 인자의 순서를 외워야 읽힌다. | `fetchSharedGroupList({ userId, groupId, listId, signal })`, `openMovie(movie, { mode: "new-record" })` 같은 호출 구조를 검토한다. 각 API의 반환 타입도 구체화한다. |
| 8 | `src/lib/taste-insights.ts:7–79,177–198` | `one`, `star`, `best`, `byRating`, `SHRINK`, `LONG_MOVIE`, `overall`, `top`, `low`의 용도·단위를 설명과 함께 추측해야 한다. 통계 묶음 타입도 `Group`이다. | `formatRating`, `formatStarRating`, `formatTopRatedFilm`, `sortFilmsByRating`, `RATING_PRIOR_SAMPLE_COUNT`, `LONG_MOVIE_MINUTES`, `overallAverageRating`, `FilmRatingGroup`. 계산 규칙과 동점 정렬을 보존한다. |
| 9 | `src/hooks/use-cloud-archive.ts:10–105` | `current.current`, `busy`, `requests`, `session`, `persist`, `update(fn)`만으로 현재 스냅샷·요청 잠금·취소 신호의 역할을 구분하기 어렵다. `update`는 로컬 변경과 원격 저장을 모두 포함한다. | `currentSnapshotRef`, `isWriteInFlightRef`, `pendingRequestControllersRef`, `sessionControllerRef`, `applyArchiveChange`, `updateArchiveState`; 인자는 `transformState`. 로컬 전용 변경 조건을 이름 있는 판정으로 드러낸다. |
| 10 | `src/lib/list-movie-picker.ts:12–24`, `src/lib/scene-model.ts:33` | 정렬의 `x`, `y`가 관람 기록이다. 미평가·관람일 없음·오름/내림차순·제목 동점 처리가 중첩 조건에 압축돼 있다. 티어 분류도 연속 삼항식이다. | `logsByMovieId`, `leftLog`, `rightLog`, `compareMovieTitles`; 누락 값과 정렬 방향을 분기별로 읽히게 한다. `ratingToTier`는 순서가 보이는 조건문으로 펼친다. |
| 11 | `src/lib/journal-model.ts:8–13,68–76` | 모든 종류의 다이어리 아이템이 여러 선택 필드를 공유한다. 사진에 어떤 필드가 필요한지, 그림·텍스트가 어떻게 다른지 타입을 읽어도 확실하지 않다. 검증도 긴 불리언 식이다. | 공통 필드와 `StampItem`, `TextItem`, `PhotoItem`, `DrawingItem`의 구별 가능한 유니온을 검토한다. 검증은 종류별로 나눈다. 저장된 JSON 필드와 호환성을 유지한다. |
| 12 | `src/lib/journal-model.ts:17–18,44–66`, `src/components/scenelog/journal-spread.tsx:39–75` | 페이지 비율 좌표와 픽셀 좌표가 섞인다. `start`, `oldH`, `rx`, `ry`와 `450`, `600`으로 계산을 따라가야 한다. `exportPages`는 파일 내보내기가 아니라 페이지 선택이다. | `spreadStartIndex`, `previousHeight`, `rotatedDeltaX`, `rotatedDeltaY`; 페이지 크기 상수와 좌표 단위를 명시한다. `exportPages` → `selectExportPages`. |
| 13 | `src/server/film-lists/schema.ts:4–11`, `src/server/film-lists/repository.ts:8–24` | `listId`, `listContent`, `listWrite`, `listDelete`는 값·동작처럼 보이지만 Zod 스키마다. `fields`, `access`, `viewer`, `pool`도 SQL 조각·ID·팩터리라는 성격을 숨긴다. | `filmListIdSchema`, `filmListContentSchema`, `filmListWriteSchema`, `filmListDeleteSchema`, `FILM_LIST_SELECT_COLUMNS`, `CAN_VIEW_FILM_LIST_SQL`, `viewerId`, `getPool`. |
| 14 | `src/components/scenelog/film-lists.tsx:28,37` | `message.includes("직접 복사")`가 공유 주소 입력창 표시 여부를 정한다. 문구를 읽어야 UI 상태를 알 수 있고 문구 수정도 동작과 연결된다. | `copyLinkStatus: "idle" \| "copied" \| "failed"` 등 의미 있는 상태를 사용하고 안내 문구를 그 상태에서 만든다. |
| 15 | `src/lib/scene-store.ts:4–5`, `src/components/scenelog/cloud-workspace.tsx:10`, `src/components/scenelog/friends-panel.tsx:12` | 공용 모델·상수가 클라이언트 로컬 저장소의 재내보내기를 거쳐 사용된다. 실제 계정 화면 옆에 샘플 계정 기반 친구 화면도 있어 진입 경로를 혼동하기 쉽다. | 순수 모델은 `scene-model`, ID는 `id`에서 직접 import한다. 샘플 코드는 경계·이름을 명시한다. `FriendsPanel`·`useSceneStore` 호출부는 정적 검색에서 찾지 못했지만 삭제 전 별도 참조 검증이 필요하다. |
| 16 | `eslint.config.mjs:5–9`, `package.json` | Next.js/TypeScript 기본 lint만 구성돼 있고 별도 포맷터 설정·스크립트가 없다. 큰따옴표/작은따옴표, 공백, 한 줄 압축 스타일이 섞여 있다. | 컨벤션에 맞는 포맷터를 별도 변경으로 도입하고 CI에 검사 명령을 추가한다. 의미 있는 명명은 자동 규칙보다 리뷰로 확인한다. |

## 바로 바꿀 수 있는 이름 목록

아래는 각 위치의 의미를 확인한 후보다. 같은 문자열을 저장소 전체에서 치환하라는 뜻은 아니다. 내보낸 이름은 모든 호출부와 테스트를 함께 바꿔야 한다.

| 위치 | 현재 | 변경 후보 | 의미 |
| --- | --- | --- | --- |
| `server/groups/repository.ts:10` | `member` | `requireGroupMember` | 그룹 회원인지 확인하고 아니면 예외 |
| `server/groups/repository.ts:11` | `owner` | `requireGroupOwner` | 그룹 소유자인지 확인하고 아니면 예외 |
| `server/groups/repository.ts:9` | `run` | `runGroupTransaction` | 트랜잭션 안에서 그룹 작업 실행 |
| `server/groups/repository.ts:10` | `c`, `g`, `u`, `r` | `client`, `groupId`, `userId`, `membershipResult` | 연결·각 ID·조회 결과 구분 |
| `components/social/groups-panel.tsx:26` | `act` | `submitGroupAction` | 서버에 그룹 변경 요청 |
| `components/scenelog/film-lists.tsx:21` | `selected` | `selectedListId` | 선택한 리스트 ID |
| `components/scenelog/film-lists.tsx:60` | `selected` | `selectedMovieIds` | 편집 중인 리스트에 담긴 영화 ID 배열 |
| `components/scenelog/film-lists.tsx:29` | `remove` | `deleteSelectedList` | 선택한 리스트 삭제 |
| `components/scenelog/film-lists.tsx:30` | `back` | `returnToListOverview` | 상세를 닫고 목록으로 돌아감 |
| `components/scenelog/film-lists.tsx:55` | `beforeClose` | `confirmCloseEditor` | 저장 상태 확인 및 변경 폐기 확인 |
| `components/scenelog/film-lists.tsx:56` | `save` | `saveFilmList` | 새 리스트 생성 또는 기존 리스트 저장 |
| `components/scenelog/film-lists.tsx:57` | `move` | `moveListItem` | 리스트 안의 영화 순서 변경 |
| `components/scenelog/film-lists.tsx:84` | `query`, `term` | `searchInput`, `debouncedSearchQuery` | 입력값과 실제 요청 검색어 구분 |
| `components/scenelog/cloud-workspace.tsx:99` | `pane.dir` | `pane.transitionDirection` | 화면 전환 방향 |
| `components/scenelog/cloud-workspace.tsx:108` | `selected` | `recordDialogSelection` | 영화·기존 기록·날짜가 담긴 다이얼로그 선택값 |
| `components/scenelog/cloud-workspace.tsx:109` | `picker` | `isMoviePickerOpen` | 영화 선택창 열림 여부 |
| `components/scenelog/cloud-workspace.tsx:144` | `myLogs` | `latestLogsByMovie` | 현재 사용자의 영화별 최신 생성 기록 배열 |
| `components/scenelog/cloud-workspace.tsx:145` | `allMyLogs` | `allViewingLogs` | 재관람을 포함한 현재 사용자 전체 기록 |
| `components/scenelog/journal-studio.tsx:29` | `book` | `journal` | 편집 중인 다이어리 |
| `components/scenelog/journal-studio.tsx:33` | `start` | `spreadStartIndex` | 펼친 페이지 쌍의 시작 인덱스 |
| `components/scenelog/journal-studio.tsx:39` | `present` | `isPresenting` | 다이어리 감상 모드 여부 |
| `components/scenelog/journal-studio.tsx:39` | `chrome` | `arePlaybackControlsVisible` | 감상 모드 조작 UI 표시 여부 |
| `components/scenelog/journal-studio.tsx:57` | `commit` | `commitJournalChange` | 편집 이력에 추가하고 변경 전달 |
| `lib/taste-insights.ts:52` | `one` | `formatRating` | 별점 소수점 한 자리 문자열 |
| `lib/taste-insights.ts:53` | `byRating` | `sortFilmsByRating` | 별점 내림차순, 동점은 생성일 내림차순 |
| `lib/taste-insights.ts:54` | `star` | `formatStarRating` | 별 기호를 포함한 별점 문자열 |
| `lib/taste-insights.ts:55` | `best` | `formatTopRatedFilm` | 정렬된 영화의 첫 항목 제목과 별점 표시 |
| `lib/taste-insights.ts:9` | `SHRINK` | `RATING_PRIOR_SAMPLE_COUNT` | 소표본 평점 보정에 쓰는 가상 표본 수 |
| `lib/taste-insights.ts:10` | `LONG_MOVIE` | `LONG_MOVIE_MINUTES` | 장편 분류 기준 시간(분) |
| `lib/scene-model.ts:31` | `today` | `getTodayInSeoul` | 서울 시간대 오늘 날짜 |
| `lib/scene-model.ts:34` | `latestLogs` | `getLatestLogsByMovie` | 사용자·영화별 최신 생성 기록 선택 |
| `lib/scene-model.ts:65` | `validState` | `isValidSampleSceneState` | 샘플 계정 ID까지 확인하는 로컬 상태 가드 |
| `lib/journal-model.ts:59` | `exportPages` | `selectExportPages` | 빈 펼침면 정책에 따라 내보낼 페이지 선택 |
| `lib/api/profile.ts:5` | `publishProfile` | `notifyProfileUpdated` | 브라우저 프로필 변경 이벤트 발생 |
| `hooks/use-cloud-archive.ts:16` | `current` | `currentSnapshotRef` | 저장 시 사용하는 현재 스냅샷 참조 |

## 실제 코드로 보는 변경 방향

그룹 권한 검사에서 이름과 줄바꿈만 개선해도 읽기 쉬워진다. 아래는 제안 예시이며 소스에 적용하지 않았다.

```ts
// 현재
const member=async(c:DatabaseClient,g:string,u:string)=>{const r=await c.query('SELECT 1 FROM scenelog.group_members WHERE group_id=$1 AND user_id=$2 AND status=\'member\'',[g,u]);if(!r.rows.length)throw unavailable();};

// 개선 방향
async function requireGroupMember(
  client: DatabaseClient,
  groupId: string,
  userId: string,
): Promise<void> {
  const membershipResult = await client.query(
    `SELECT 1
     FROM scenelog.group_members
     WHERE group_id = $1
       AND user_id = $2
       AND status = 'member'`,
    [groupId, userId],
  );

  if (membershipResult.rows.length === 0) {
    throw unavailable();
  }
}
```

## 적용 순서와 검증

1. **컨벤션 고정:** `docs/code-conventions.md`를 기준으로 하고 `AGENTS.md`·README에서 연결한다. 이번 작업 범위다.
2. **코드 펼치기:** 기능별로 한 줄 선언·JSX·SQL을 펼친다. 포맷 전용 변경에는 이름 변경이나 로직 수정을 섞지 않는다. 다른 작업이 진행 중인 파일은 그 변경을 보존한다.
3. **이름 바꾸기:** 그룹 권한 검사 → 리스트와 검색 상태 → 다이어리 상태 → 취향 계산 순으로 선언·참조·테스트를 함께 바꾼다. 문자열 일괄 치환은 피한다.
4. **동작을 드러내는 API:** 조회/업로드/삭제를 분리하고 옵션 객체를 도입한다. 인증·권한·취소·revision 동작을 보존한다.
5. **책임 분리:** 메인 화면과 편집기를 화면·상태·이벤트 책임별로 나눈다. 컴포넌트 분리 후 포커스, 선택 상태, 저장·닫기, 재관람, 페이지 이동을 확인한다.

후속 리팩터링의 기존 테스트 연결:

| 변경 영역 | 우선 확인할 기존 테스트와 동작 |
| --- | --- |
| 그룹 권한·액션 | `tests/groups.test.ts`; 회원/소유자 구분, 초대 수락·거절, 공유 권한 |
| 영화 리스트·정렬 | `tests/film-lists.test.ts`, `tests/list-movie-picker.test.ts`; 미평가·날짜 없음·동점·중복 선택 |
| 개인 기록 저장 | `tests/archive-api.test.ts`, `tests/scene-archive.test.ts`; revision 충돌·소유권·0점/미평가·재관람 |
| 취향 계산 | `tests/taste-insights.test.ts`, `tests/taste-profile.test.ts`; 표본 수·보정값·동점 정렬 |
| 다이어리 | `tests/journal.test.ts`, `tests/account-journals.test.ts`; 페이지 쌍·좌표·빈 페이지·저장 복원. 드래그·실행 취소·감상·내보내기는 UI 확인 추가 |
| 프로필·도전과제 API | `tests/achievement-client.test.ts`, `tests/achievements.test.ts`; 조회·장착 구분, 아바타 업로드/삭제 UI 확인 |

기능 변경 시 저장소의 `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` 기준을 따른다. 이번 문서 작업에서는 테스트를 실행하지 않았으며 실행 결과를 주장하지 않는다.

## 유지할 만한 기존 코드

- `use-movies.ts`의 성공/오류 구별 타입과 요청 취소 흐름은 설명하기 좋은 출발점이다. 모든 짧은 `result`·`key`를 무조건 길게 바꿀 필요는 없다.
- `archive/repository.ts`의 일관된 스냅샷과 revision 잠금 설명은 “왜 이런 구현이 필요한지”를 알려 주는 주석이다.
- `collection-insights.ts`는 생성일을 관람일로 가장하지 않는 이유를 설명한다. 가독성 개선 시 이 규칙을 보존해야 한다.
- `getDayCover`, `mergeMovieCatalog`, `isFilmJournal`, `fetchMovieDetail`처럼 이미 대상과 목적이 드러나는 이름은 유지한다.

이 점검은 가독성·유지보수성 검토다. 동작 오류나 보안 취약점의 유무를 확정하는 별도 검증은 수행하지 않았다.
