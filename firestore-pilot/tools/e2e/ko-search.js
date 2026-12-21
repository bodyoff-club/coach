// [12-21] 회원 검색 공통(KO) 단위 시험 — 서버·브라우저 없이: node tools/e2e/ko-search.js
// ① 원본 team/shared/kosearch.js = PC(team/public/pc/index.html) = 모바일(team/m-src/team.js·team/public/m/team.js) 같은 코드인지
// ② 초성(쌍자음)·부분 문자열·겹자음·섞인 입력·연락처/회원번호·정확/앞부분 우선·기존 순서 유지
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '../../..');
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const block = f => { const s = fs.readFileSync(path.join(R, f), 'utf8'), m = s.match(/\/\* KOSEARCH BEGIN[\s\S]*?\/\* KOSEARCH END \*\//); return m ? m[0].split('\n').map(l => l.trim()).join('\n') : null; };
const src = block('team/shared/kosearch.js');
for (const f of ['team/public/pc/index.html', 'team/m-src/team.js', 'team/public/m/team.js']) T('같은 코드: ' + f, block(f) === src);
const KO = new Function(src + '\nreturn KO;')();
const eq = (n, a, b) => T(n, JSON.stringify(a) === JSON.stringify(b), a);
eq('초성 ㄱㅅㅎ → 강승헌 정확', KO.rank('ㄱㅅㅎ', '강승헌'), 0);
eq('초성 ㄱㄷㅎ → 김도현', KO.rank('ㄱㄷㅎ', '김도현'), 0);
eq('초성 앞부분 ㄱㅅ', KO.rank('ㄱㅅ', '강승헌'), 1);
eq('초성 가운데 ㅅㅎ', KO.rank('ㅅㅎ', '강승헌'), 2);
eq('초성 안 맞음', KO.rank('ㄴㅅㅎ', '강승헌'), -1);
eq('이름 그대로', KO.rank('강승헌', '강승헌'), 0);
eq('부분 문자열 승헌', KO.rank('승헌', '강승헌'), 2);
eq('띄어쓰기 무시', KO.rank(' 강 승', '강 승헌'), 1);
eq('쌍자음 ㄲ → 꽃님', KO.rank('ㄲㄴ', '꽃님'), 0);
eq('쌍자음 ㄸ·ㅃ·ㅉ·ㅆ', ['ㄸ', 'ㅃ', 'ㅉ', 'ㅆ'].map((q, i) => KO.rank(q, ['딸기', '빵', '짱', '쌀'][i])), [1, 0, 0, 0]);
eq('ㄱ 은 ㄲ 과 다름', KO.rank('ㄱ', '꽃님'), -1);
eq('겹자음 ㄳ → ㄱㅅ 으로도', KO.rank('ㄳㅎ', '강승헌'), 0);
eq('겹자음 ㅄ', KO.rank('ㄱㅄ', '김보선'), 0);
eq('겹자음 안 맞으면 부분 문자열로', KO.rank('ㄳ', '넋'), -1);
eq('한글·초성 섞인 입력 → 부분 문자열', KO.rank('강ㅅ', '강승헌'), -1);
eq('영문 대소문자', KO.rank('kim', 'KIM 철수'), 1);
eq('연락처 숫자', KO.rank('1234', '홍길동', ['010-1234-5678']), 2);
eq('연락처 하이픈 입력', KO.rank('010-1234', '홍길동', ['01012345678']), 1);
eq('회원번호 정확', KO.rank('1003', '홍길동', [null, '1003']), 0);
eq('숫자 2자리는 부분 일치 안 봄', KO.rank('12', '홍길동', ['1234']), -1);
eq('숫자 2자리 회원번호 정확', KO.rank('12', '홍길동', ['12']), 0);
eq('빈 검색어 = 모두', KO.rank('', '아무개'), 0);
const L = ['박강', '김강승', '강', '강승헌'];
eq('정확 > 앞부분 > 가운데, 같은 순위는 기존 순서', KO.order(L, '강', x => x), ['강', '강승헌', '박강', '김강승']);
eq('초성 정렬', KO.order(L, 'ㄱ', x => x), ['강', '김강승', '강승헌', '박강']);
eq('검색어 없으면 그대로', KO.order(L, '', x => x), L);
eq('hit 거르기', L.filter(x => KO.hit('ㄱㅅ', x)), ['김강승', '강승헌']);
console.log(`\n${ok} OK, ${bad} FAIL`); process.exit(bad ? 1 : 0);
