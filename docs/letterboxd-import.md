# Letterboxd ZIP 가져오기

2026-12-16에 기능 도입을 보류했다. 재개 일정은 미정이다.

## 보류한 기능

Letterboxd에서 내보낸 ZIP의 관람 일지, 리뷰, 별점, 본 영화, 찜 목록을 SceneLog 기록으로 가져오는 기능이다. 원형에서는 영화 후보와 기존 기록의 충돌을 미리 확인한 뒤 저장할 수 있다.

## 재개할 때

원형은 커밋 `6677281ede020774baa67e644e009023afed5363`에 있다. 같은 커밋에 국내 OTT 조회와 안경 UI 변경도 포함돼 있으므로, 최신 `dev`에서 가져오기 화면·API·파서와 관련 테스트만 골라 반영한다.

기본 개발 저장소에 보관한 Git 번들에서 아래 명령으로 원형을 확인할 수 있다. 첫 번째 명령은 현재 브랜치와 작업 파일을 유지한 채 커밋을 읽어 온다.

```sh
git fetch .local/git-archives/2026-12-16-scenelog.bundle refs/heads/feat/film-lists
git show FETCH_HEAD -- src/lib/letterboxd tests/letterboxd-import.test.ts
```

재개 시 같은 ZIP을 두 번 가져와도 기록이 늘지 않는지, 같은 날 두 번 본 영화의 회차가 유지되는지, 영화 후보가 여러 개일 때 사용자가 선택할 수 있는지 확인한다.
