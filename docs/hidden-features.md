# 숨겨 둔 기능

화면에서는 감췄지만 나중에 다시 살리려고 코드와 데이터 구조를 남겨 둔 기능입니다. 아래 파일 경로는 `apps/web` 기준입니다.

## 컬렉션 > 다이어리 (연도별 꾸미기 다이어리)

- **숨긴 날:** 2026-12-19
- **되살리는 방법:** `src/components/moviemo/cloud-workspace.tsx`의 `IS_FILM_JOURNAL_VISIBLE`을 `true`로 바꿉니다.
- **관람일지(달력)와 다릅니다.** 하단 메뉴의 관람일지는 그대로 보입니다.
- **사용자가 만든 다이어리:** 지우지 않았습니다. 브라우저 저장소에 그대로 있어, 되살리면 다시 보입니다.

### 구조

| 파일 | 역할 |
| --- | --- |
| `src/components/moviemo/film-journal.tsx` | 다이어리 탭 첫 화면(연도별 책장, 새 다이어리) |
| `src/components/moviemo/journal-shelf.tsx` | 책장 넘겨 보기 |
| `src/components/moviemo/journal-studio.tsx` | 다이어리 꾸미기·감상 편집기 |
| `src/components/moviemo/journal-spread.tsx` | 펼친 두 쪽의 편집 영역 |
| `src/components/moviemo/journal-export.tsx` | 책장 넘김 영상 내보내기 |
| `src/lib/journal-model.ts` | 다이어리 데이터 형식 |
| `src/lib/account-journals.ts`, `src/lib/journal-assets.ts` | 브라우저 저장 |
| `src/lib/journal-render.ts`, `src/lib/journal-video.ts` | 쪽 그리기와 MP4 만들기 |
| `tests/journal.test.ts` | 데이터 형식 테스트 |
