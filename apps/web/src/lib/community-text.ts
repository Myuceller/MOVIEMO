// 영화 속 폭력·범죄에 대한 감상 자체를 금지하지 않도록 직접적인 협박과 반복 광고 위주로 판단한다.
export function containsProhibitedText(value: string) {
  const normalized = value.normalize("NFKC").toLowerCase().replace(/[\s\p{Cf}\p{P}]/gu, "");
  if (/(?:너희?집주소|니집주소|네집주소|너전화번호|니전번)(?:를|을)?(?:뿌린다|퍼뜨린다|공개해버린다)/u.test(normalized)) return true;
  if (/(?:너|니|네)(?:새끼|를)?(?:찾아가서|집에찾아가서|지금당장)죽여(?:버린다|버릴거야|버리겠다)/u.test(normalized)) return true;
  if (/(?:씨발새끼|시발새끼|개새끼야|병신새끼|killyourself)/u.test(normalized)) return true;
  const urls = value.match(/https?:\/\/[^\s]+/giu) ?? [];
  return urls.length >= 5 || (urls.length >= 3 && new Set(urls).size === 1);
}
