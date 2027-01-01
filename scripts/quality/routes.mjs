// One representative URL per App Router template, plus the distinct views served at /app.
export function pageRoutes({ movieId = '157336', personId, listId, tierListId } = {}) {
  const loginForm = 'main form:has(button[data-provider="google"]):has(button[data-provider="kakao"]) input[autocomplete="current-password"]';
  const filmResults = 'main article a[href^="/movies/"]';
  const publicRecords = '.public-profile-records:not(:has([role="alert"], [role="status"])) #public-records-title';
  const guestCatalog = 'section[aria-labelledby="discover-title"] article button';
  const guestTabs = [
    ['diary', '달력에 남은'],
    ['collection', '나의 영화', 'main input[aria-label="영화 기록 검색"]'],
    ['friends', '친구들', 'main:not([aria-busy]) #guest-friends-title'],
    ['print', 'Print it.', 'main input[aria-label="프린트 제목"]'],
  ];
  return [
    { id: 'landing', path: '/', selector: 'main [aria-label="영화 기록 미리보기"]' },
    { id: 'films', path: '/films', selector: filmResults },
    { id: 'director', template: '/directors/[id]', path: '/directors/christopher-nolan', selector: filmResults },
    { id: 'award', template: '/awards/[id]', path: '/awards/oscars', selector: filmResults },
    { id: 'films-page-2', template: '/films', path: '/films?page=2', selector: filmResults },
    { id: 'film-search', template: '/films', path: '/films?query=인터스텔라', selector: filmResults, noindex: true },
    { id: 'movie', template: '/movies/[id]', path: '/movies/' + encodeURIComponent(movieId), selector: 'main article dl' },
    { id: 'person', template: '/people/[id]', path: personId && '/people/' + encodeURIComponent(personId), fixture: '--person-id', selector: publicRecords, heading: '님의 기록' },
    { id: 'shared-list', template: '/lists/[id]', path: listId && '/lists/' + encodeURIComponent(listId), fixture: '--list-id', selector: 'main h1', noindex: true },
    {
      id: 'shared-tier-list',
      template: '/tier-lists/[id]',
      path: tierListId ? '/tier-lists/' + encodeURIComponent(tierListId) : '/tier-lists/invalid-link',
      selector: tierListId ? 'main h1' : 'main [role="alert"]',
      noindex: true,
      diagnostic: !tierListId,
    },
    { id: 'admin', path: '/admin', selector: 'main#main h1', noindex: true },
    { id: 'login', path: '/login', selector: loginForm, noindex: true },
    { id: 'terms', path: '/terms', selector: 'main article #membership', heading: '서비스 이용약관', noindex: true },
    { id: 'privacy', path: '/privacy', selector: 'main article #protection', heading: '개인정보 처리방침', noindex: true },
    { id: 'support', path: '/support', selector: 'main #account', heading: '문의와 신고', noindex: true },
    { id: 'account-deletion', path: '/account/delete', selector: 'main #deletion-guide', heading: '회원 탈퇴', noindex: true },
    { id: 'settings-guest', path: '/settings', selector: loginForm, noindex: true },
    { id: 'app', path: '/app', selector: guestCatalog, noindex: true },
    { id: 'discover', template: '/app', path: '/app#discover', selector: guestCatalog, noindex: true },
    {
      id: 'themes', template: '/app', path: '/app#themes', noindex: true,
      // Verify the active tab and the guest recommendation view, independent of its localized copy.
      selector: 'body:has(nav a[href="#themes"][aria-current="page"]) main:not([aria-busy="true"]) header:has(+ button[type="button"]) > h1:not(:empty)',
    },
    ...guestTabs.map(([id, heading, selector = 'main h1']) => ({
      id, template: '/app', path: '/app#' + id, heading, noindex: true,
      selector,
    })),
    { id: 'callback-invalid-link', path: '/auth/callback', selector: 'main [role="alert"]', heading: '로그인 확인', noindex: true },
    { id: 'reset-invalid-link', path: '/auth/reset-password', selector: 'main [role="alert"]', heading: '비밀번호 재설정', noindex: true },
    { id: 'not-found', template: 'not-found', path: '/__moviemo_quality_missing__', selector: 'main h1', heading: '기록되지 않은', status: 404, diagnostic: true },
  ];
}
