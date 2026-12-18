# SCENELOG 코드 컨벤션

확정일: 2026-12-08. 적용 대상: 이 저장소의 TypeScript, React, 서버 코드와 테스트.

**짧은 코드보다 읽는 사람이 의도와 흐름을 바로 알 수 있는 코드를 작성한다.** 새 코드와 수정하는 코드부터 적용한다. 기존 코드의 이름 변경, 포맷 변경, 동작 변경은 구분해서 진행한다.

## 1. 변수 이름은 대상과 역할을 표현한다

- 변수·함수는 `camelCase`, 타입·컴포넌트는 `PascalCase`, 파일은 `kebab-case`를 사용한다.
- `m`, `l`, `u`, `g`, `c` 대신 `movie`, `filmLog`, `userId`, `groupId`, `client`를 쓴다. 짧은 배열 콜백에서도 대상 이름을 생략하지 않는다.
- ID는 `selectedListId`, 객체는 `selectedList`, 배열은 `selectedMovieIds`처럼 구분한다.
- Map은 `moviesById`, `latestLogsByMovieId`, Set은 `selectedMovieIds`처럼 키나 원소를 드러낸다.
- 넓은 범위에서 `data`, `result`, `selected`, `current`, `next`만 사용하지 않는다. `groupOverview`, `selectedJournalItem`, `nextArchiveSnapshot`처럼 대상을 붙인다.
- 짧은 범위에서 문맥이 명확한 `response`, `error`, `value`, `item`은 허용한다. 모든 변수에 긴 접두사를 붙이지 않는다.
- `id`는 단일 객체의 고유 식별자 필드에 사용할 수 있다. 여러 ID를 함께 받는 인자는 `userId`, `groupId`, `listId`로 구분한다.
- `x`, `y`는 좌표에서, `i`는 단순 인덱스 반복에서 허용한다. 간단한 정렬식의 `a`, `b`도 허용하지만 여러 속성과 분기를 비교하면 `leftMovie`, `rightMovie`처럼 쓴다. Canvas 안의 `ctx`처럼 분야에서 통용되고 범위가 짧은 약어는 허용한다.
- 이벤트 변수는 `event`, 잡힌 예외는 `error`로 쓴다.

## 2. 같은 개념은 같은 용어를 쓴다

| 개념 | 사용할 용어 | 구분할 내용 |
| --- | --- | --- |
| 영화 자체 | `movie` / `movies` | `film`, `m`, `item`을 불필요하게 혼용하지 않는다. |
| 한 번의 관람 기록 | 기존 타입 `FilmLog`, 변수 `filmLog` / `filmLogs` | 콘솔 로그·영화 객체·다이어리와 구분한다. 작은 전용 함수의 `log`는 허용한다. |
| 사용자가 만든 영화 리스트 | 기존 타입 `FilmList`, 변수 `filmList` / `filmLists` | 전체 영화 목록, 찜 목록과 구분한다. |
| 꾸미는 영화 다이어리 | 기존 타입 `FilmJournal`, 변수 `journal` | `book`과 혼용하지 않는다. |
| 다이어리 페이지 | `journalPage`, `activePageIndex` | API 페이지 번호 `pageNumber`와 구분한다. |
| 펼친 두 페이지의 시작 위치 | `spreadStartIndex` | 인덱스는 0부터, 사용자에게 보여주는 페이지 번호는 1부터다. |
| 로그인 사용자 | `user` 객체 / `userId` 문자열 | 조회 대상은 `profileUserId`, 소유자는 `ownerId`, 열람자는 `viewerId`로 구분한다. |
| 친구 그룹 | `friendGroup`, `groupId` | 취향 통계의 묶음은 `ratingGroup` 등으로 구분한다. |
| 검색 입력 / 요청에 반영된 검색어 | `searchInput` / `debouncedSearchQuery` | 정규화된 검색어는 `normalizedSearchQuery`로 구분한다. |

기존 공개 타입 `FilmLog`, `FilmList`, `FilmJournal`을 단어 통일만을 위해 일괄 변경하지 않는다. DB 열, JSON 필드, localStorage 키, API 경로, 액션 문자열은 데이터 계약이다. 로컬 변수 이름 변경과 분리해서 다룬다.

## 3. 불리언·단위·상태를 이름으로 구분한다

- 불리언: `isSaving`, `isMoviePickerOpen`, `hasNextPage`, `canEditList`, `shouldSkipEmptyPages`.
- 명사처럼 보이는 `picker`, `present`, `chrome`, `sound`를 불리언 이름으로 쓰지 않는다.
- 관련 없는 작업에 `busy` 하나를 공유하지 않는다. 실제로 구분되는 작업이면 `isImportingPhotos`, `isExportingJournal`로 구분한다.
- 여러 불리언으로 하나의 작업 상태를 표현하기 어려워지면 `status: "idle" | "loading" | "success" | "error"` 같은 구별 가능한 상태를 사용한다. 간단한 토글에는 불리언을 유지한다.
- 시간과 크기: `SEARCH_DEBOUNCE_MS`, `LONG_MOVIE_MINUTES`, `MAX_UPLOAD_BYTES`, `viewportWidthPx`처럼 단위를 표시한다.
- 픽셀과 페이지 비율을 변환하는 코드에는 단위·좌표계를 설명한다. `450`, `600`처럼 이미 이름 붙은 페이지 크기는 기존 상수를 재사용한다.

## 4. 함수 이름은 동작과 대상을 표현한다

| 형태 | 의미 | 예시 |
| --- | --- | --- |
| `get` / `select` / `find` | 메모리에서 값을 얻거나 고른다. `find`는 없을 수 있음을 표현한다. | `getLatestLogsByMovie`, `findMovieById` |
| `fetch` | API·네트워크에서 조회한다. | `fetchOwnProfile`, `fetchGroupOverview` |
| `read` | 저장소에서 읽는다. | `readAccountJournals` |
| `create` / `save` / `update` / `delete` | 생성·저장·수정·삭제한다. | `saveFilmList`, `deleteProfileAvatar` |
| `build` / `calculate` / `format` | 값 생성·계산·문자열 표시를 한다. | `buildGenreRankInsight`, `formatRating` |
| `is` / `has` / `can` | 부수 효과 없이 참·거짓을 판정한다. | `isFilmJournal`, `canEditList` |
| `require` / `assert` | 조건을 검사하고 충족하지 않으면 오류를 던진다. | `requireGroupMember`, `requireGroupOwner` |
| `handle` | UI 이벤트를 처리한다. | `handleMovieSelect`, `handleSaveClick` |
| `on` | 컴포넌트가 전달받는 콜백 prop이다. | `onMovieSelect`, `onSave` |

- `act`, `run`, `do`, `process`, `apply`만으로 함수 이름을 끝내지 않는다. 감춰진 효과를 표현한다: `runGroupTransaction`, `applyGroupAction`, `commitJournalChange`.
- 조회 이름의 함수가 인자에 따라 삭제까지 수행하지 않게 한다. 공개 함수는 `fetchOwnProfile`, `uploadProfileAvatar`, `deleteProfileAvatar`처럼 나누고 인증·HTTP 구현은 내부에서 공유할 수 있다.
- `publishProfile`처럼 네트워크 공개로 오해할 이름 대신 실제 동작이 브라우저 이벤트라면 `notifyProfileUpdated`를 사용한다.
- `confirmDiscardChanges`처럼 사용자 확인창을 띄우는 함수는 순수 판정 함수로 이름 붙이지 않는다.
- 객체 이름으로 대상이 충분히 드러나면 `filmListRepository.create()`처럼 간결한 메서드 이름은 허용한다.

## 5. 호출부에서 의미가 보이게 한다

서로 헷갈리는 ID, 선택적 인자, 동작을 바꾸는 불리언이 함께 있으면 옵션 객체를 쓴다. 단순한 두 인자 함수까지 기계적으로 바꾸지 않는다.

```ts
// 호출부에서 새 기록 생성과 공유 리스트 조회의 의도가 드러난다.
openMovie(movie, { mode: "new-record", watchedOn: selectedDate });

fetchSharedGroupList({
  userId,
  groupId,
  listId,
  signal,
});
```

`openMovie(movie, undefined, true)` 또는 `requestGroups(userId, groupId, undefined, undefined, listId)`처럼 선언부를 열어야 뜻을 알 수 있는 호출을 줄인다. 구체적인 API 함수의 반환 타입은 그 동작에 맞게 정한다. 호출자가 임의의 `<T>`를 지정하는 방식은 저수준 공통 요청 함수 안에 제한한다.

## 6. 한 줄에 한 가지 흐름을 둔다

- 들여쓰기 2칸, 세미콜론 사용, JS/TS 문자열 큰따옴표, 줄바꿈 LF, 파일 끝 개행을 사용한다.
- 한 줄에 변수 선언 하나, 문장 하나를 기본으로 한다. 여러 `useState`·`useRef` 선언을 쉼표로 묶지 않는다.
- 권장 줄 길이는 100자다. 긴 URL·문자열을 억지로 조각내지는 않지만 로직·JSX를 한 줄에 압축하지 않는다.
- `if`, 반복문, `try/catch/finally`는 블록과 줄바꿈으로 흐름을 드러낸다.
- JSX 속성과 자식이 많으면 여러 줄로 펼친다. 속성 순서는 정체성(`key`, `id`), 표시 데이터, 상태, 콜백 순서를 기본으로 하되 spread의 평가·덮어쓰기 순서를 바꾸지 않는다.
- 단일 조건의 간단한 삼항 연산자는 허용한다. 중첩 삼항 연산자는 `if`, `switch`, 의미 있는 값 계산 함수로 바꾼다.
- JSX 안에서 여러 상태 변경, 저장, 파일 생성, 중첩 반복을 수행하지 않는다. `handleBackupDownload`, `handleMovieSelect` 같은 함수로 빼서 의도를 표현한다.

## 7. 책임이 섞이면 나누고, 흐름이 잘 보이면 유지한다

- 컴포넌트는 화면 조합, 이벤트 함수는 사용자 동작, 훅은 연관된 상태·생명주기, 순수 함수는 계산을 담당한다.
- 메인 화면의 검색·달력·컬렉션과 다이어리의 편집 이력·사진 가져오기·감상 재생처럼 독립된 책임을 분리한다.
- 줄 수만으로 함수를 쪼개지 않는다. 분리한 이름이 설명을 더해 주는지, 읽기 위해 오가야 하는 파일이 과하게 늘어나지 않는지 확인한다.
- 새 공통 함수·계층은 실제로 같은 책임이 반복될 때 도입한다.
- 객체를 직접 바꾸는 함수는 그 사실이 드러나게 한다. 순수 계산 함수에서 입력 객체를 몰래 변경하지 않는다.

## 8. 타입과 규칙이 설명을 대신하게 한다

- `strict` 설정을 유지한다. `any`, `as`, `!`로 이해하기 어려운 상태를 덮지 않는다. 외부 입력은 `unknown`에서 검증한다.
- 종류별 필수 필드가 다른 데이터는 구별 가능한 유니온을 우선 검토한다. 예: `JournalItem`의 사진은 `assetId`, 텍스트는 `text`가 필요하다.
- 검증 스키마는 `Schema`로 끝낸다: `filmListContentSchema`, `filmListWriteSchema`.
- `Record<string, ...>`와 Map에는 키의 의미를 이름이나 타입으로 표현한다.
- 복잡한 props는 `JournalStudioProps`처럼 이름 있는 타입으로 분리한다. 단순한 props까지 별도 파일로 만들지는 않는다.
- 업무 규칙을 보존한다: 미평가 `null`과 0점, 관람일 `watchedOn`과 생성일 `createdAt`, 영화별 최신 기록과 전체 재관람 기록은 다르다.

## 9. 주석·오류·파일 경계

- 팀 설명은 한국어를 기본으로 하고, 주석에는 이유·업무 규칙·단위·예외 처리 근거를 쓴다. 코드의 동작을 그대로 번역하는 주석은 줄인다.
- 오류를 정상적인 빈 목록으로 숨기지 않는다. 실패를 무시해도 되는 기능은 이유를 기록한다.
- `apps/web` 안에서 서버 구현은 `src/server`, 웹 계약은 `src/types`, 브라우저 API는 `src/lib/api`, 화면은 `src/components`, 훅은 `src/hooks`에 둔다.
- 모바일은 `apps/mobile`, 웹·모바일 공통 타입은 `packages/types`, 기기와 무관한 규칙은 `packages/domain`, 공통 요청은 `packages/api-client`에 둔다. 공통 코드는 앱 내부를 가져오지 않는다.
- 공유 타입을 가져오기 위해 서버 구현이나 클라이언트 저장소를 경유하지 않는다. `import type`과 직접적인 모듈 경로를 사용한다.
- 기능 디렉터리를 넘으면 `@/` 별칭을 사용한다. 같은 기능 안에서는 `./` 상대 경로를 허용한다.
- 샘플 데이터와 로컬 체험 코드는 이름·경로로 실제 계정 기능과 구분한다.

## 10. 적용과 검증

현재 저장소에는 Next.js/TypeScript ESLint 기본 설정과 TypeScript strict가 있으며, 전용 포맷터 설정·스크립트는 없다. **이 문서만으로 이름이나 포맷이 자동 검사되는 것은 아니다.** 포맷터 도입은 별도 변경으로 진행한다.

1. 먼저 기존 코드의 의미와 호출부를 확인한다.
2. 포맷 변경과 이름 변경을 나누고, 이름 변경은 선언·참조·테스트를 함께 수정한다.
3. DB·JSON·localStorage·API 계약과 사용자 화면 문구를 단순 치환 대상으로 삼지 않는다.
4. 변경한 기능의 기존 테스트, 타입 검사, lint를 실행한다. UI 구조를 바꾸면 해당 사용자 동작과 화면도 확인한다.
5. PR 전 저장소 검증 기준인 `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run build:mobile`을 루트에서 실행한다. 문서만 바꾼 경우에는 링크·내용·diff를 확인한다.

리뷰의 핵심 질문: **“이름만 보고 대상과 동작을 알 수 있는가?”, “정상 흐름이 위에서 아래로 읽히는가?”, “이해하려고 다른 파일을 과하게 열어야 하는가?”**
