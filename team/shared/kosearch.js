/* KOSEARCH BEGIN — [12-21] 회원 검색 공통 (PC·모바일 같은 코드. 원본 team/shared/kosearch.js, 시험 tools/e2e/ko-search.js 가 세 곳이 같은지 확인해요)
   · 초성만 입력(ㄱㅅㅎ·ㄲㄷ 등, 쌍자음 포함) → 이름 초성과 비교
   · 그 밖의 입력 → 이름 부분 문자열 (띄어쓰기·대소문자 무시). 한글 섞인 초성('강ㅅ') 같은 입력도 이 방식으로
   · 겹자음(ㄳ·ㄺ…): 부분 문자열로 찾고, 풀어 쓴 초성(ㄳ → ㄱㅅ)으로도 찾아요 (윈도우 한글 입력기는 ㄱ·ㅅ 을 이어 치면 ㄳ 으로 합쳐요)
   · 숫자(-·공백 무시) → 연락처·회원번호 숫자에서도 찾기 (3자리 이상은 부분 일치, 1~2자리는 회원번호 정확 일치만)
   · 순위: 정확 일치 0 > 앞부분 일치 1 > 가운데 포함 2, 없으면 -1. KO.order 는 순위로만 다시 세우고 같은 순위끼리는 기존 정렬 그대로(안정 정렬) */
const KO = (() => {
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', CHO_SET = new Set(CHO);
  const JONG = 'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';   // 받침 자모(U+11A8~) → 호환 자모
  const jamo = s => s.replace(/[\u1100-\u1112]/g, ch => CHO[ch.charCodeAt(0) - 0x1100]).replace(/[\u11A8-\u11C2]/g, ch => JONG[ch.charCodeAt(0) - 0x11A8]);   // 맥·아이폰 입력기가 조합 중 글자를 첫소리 자모(ᄀ)로 줄 때도 ㄱ 으로
  const norm = s => jamo(String(s == null ? '' : s).normalize('NFC')).toLowerCase().replace(/\s+/g, '');
  const cho = s => Array.from(norm(s), ch => { const c = ch.charCodeAt(0) - 0xAC00; return c >= 0 && c < 11172 ? CHO[(c / 588) | 0] : ch; }).join('');
  const isCho = q => q.length > 0 && Array.from(q).every(ch => CHO_SET.has(ch));
  const PAIR = { 'ㄳ': 'ㄱㅅ', 'ㄵ': 'ㄴㅈ', 'ㄶ': 'ㄴㅎ', 'ㄺ': 'ㄹㄱ', 'ㄻ': 'ㄹㅁ', 'ㄼ': 'ㄹㅂ', 'ㄽ': 'ㄹㅅ', 'ㄾ': 'ㄹㅌ', 'ㄿ': 'ㄹㅍ', 'ㅀ': 'ㄹㅎ', 'ㅄ': 'ㅂㅅ' };
  const at = (hay, q) => !hay ? -1 : hay === q ? 0 : hay.startsWith(q) ? 1 : hay.includes(q) ? 2 : -1;
  const best = (a, b) => a < 0 ? b : b < 0 ? a : Math.min(a, b);
  const rank = (query, name, extra) => {
    const q = norm(query);
    if (!q) return 0;
    let r = isCho(q) ? at(cho(name), q) : at(norm(name), q);
    if (r < 0 && /[ㄳㄵㄶㄺ-ㅀㅄ]/.test(q)) { const x = Array.from(q, ch => PAIR[ch] || ch).join(''); if (isCho(x)) r = at(cho(name), x); }
    const dq = q.replace(/[-.()+]/g, '');
    if (/^\d+$/.test(dq)) (Array.isArray(extra) ? extra : [extra]).forEach(x => { const d = String(x == null ? '' : x).replace(/\D/g, ''); r = best(r, dq.length >= 3 ? at(d, dq) : d === dq ? 0 : -1); });   // 1~2자리는 회원번호 정확 일치만
    return r;
  };
  const hit = (query, name, extra) => rank(query, name, extra) >= 0;
  const order = (list, query, nameOf, extraOf) => {
    if (!norm(query)) return list;
    return list.map((x, k) => [x, rank(query, nameOf(x), extraOf ? extraOf(x) : null), k]).map(a => (a[1] < 0 && (a[1] = 9), a)).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(a => a[0]);   // 거르지는 않아요(안 맞는 건 맨 끝): 거르기는 KO.hit
  };
  return { norm, cho, isCho, rank, hit, order };
})();
/* KOSEARCH END */
