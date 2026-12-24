# 화면 시험 (에뮬레이터)

1. Firestore 에뮬레이터 켜기 (포트 8085)
2. `API_URL=http://127.0.0.1:8090/api sh hosting/build.sh demo`
3. `PROJ=demo-pc node tools/e2e/server.js hosting/out/team` (가상 회원 30명 자동 생성)
4. `node tools/e2e/pc-pass.js` : PC 수강권 관리 전체 흐름 + 부분 갱신 합친 결과 = 다시 받은 결과
5. `node tools/e2e/m-lite.js` : 모바일 목록 요약 → 회원 열면 상세 받기 (먼저 p04 에 오래된 기록을 넣어 두면 차이가 보여요)
5-1. `PROJ=demo-exam node tools/e2e/server.js hosting/out/team` → `node tools/e2e/m-exam.js` : 모바일 운동검사 → PC 같은 기능평가·결과 리포트 화면(전체 화면) → 저장·발행 → 모바일 목록 갱신, 강사 담당 외 회원 차단
5-2. `PAY_FROM=<지난달> PROJ=demo-pay node tools/e2e/server.js hosting/out/team` → `node tools/e2e/m-pay.js` : 모바일 예상 급여(서버 금액과 같음)·강사 확인·대표 정산표 8항목·노쇼 상세·확정·검증용 마감/해제·급여 설정(적용 시작 월, 예상 금액 확인, 확정 금액 불변) (32항목)
5-3. `PAY_FROM=<지난달> PROJ=demo-pcpay node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-pay.js` : PC 급여 정산 탭 — 강사 본인만·대표 전체/합계·상세·수업 강사 지정·보너스/차감(＋ 추가)·확정/취소/지급·급여 설정 미리보기·CSV 합계 = 서버 (20항목). PAY_FROM 은 시험 서버 전용 정산 시작 월
6. 세 화면 연동: `GAS=1 PROJ=demo-cross node tools/e2e/server.js hosting/out/team` + `(cd hosting/out/club && python3 -m http.server 8091)` → `node tools/e2e/cross.js`
   PC 대표 수강권 등록 → 모바일 수업 완료 및 전송 → PC 확인 대기 → 회원앱 도착 팝업·차감 내역·확인 → PC·모바일 확인 완료, 잔여 같음.
   `GAS=1` 은 지금 테스트 Apps Script 와 같은 응답 방식, 빼면 Firestore 방식(목록 요약·바뀐 회원만).
7. 강사 계정·강사 설정 (12-18): `PLATFORM=1 PROJ=demo-acc<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/accounts.js`
   실제 서버와 같은 플랫폼 층(해시 비밀번호·자리 문서)으로: 대표 강사 설정 표(등록한 강사만, 스탭→강사 N) · ＋ 강사 추가 · 임시 비밀번호 첫 로그인 변경 · 본인 이름/비밀번호 변경 · PC 설정 탭 · 검사자 예전 이름 표시 (31항목)
8. 모바일 실사용 수정 (12-18): `PROJ=demo-res<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/m-result.js`
   운동검사 '검사 결과' 탭 값 = 회원앱(view) 값(방사형·항목별 점수·심폐), 검사일·검사자, 예전 검사 선택, 담당 외 차단, 상단 상태바 색(팝업 열림/닫힘), 과제 운동 라이브러리 검색·선택·자동 입력·원본 불변·직접 입력·회원앱 전달 (26항목)
   `node tools/e2e/m-layout.js` : 팝업·입력 화면 15개 × 아이폰 SE·16·16 Pro Max — 칸 넘침·높이·두 칸 간격·좌우 여백·가로 밀림 (46항목). iOS Safari 날짜 칸·상태바는 실제 아이폰에서 확인
9. PC 고객 목록 검색·필터·정렬 (12-18): `PROJ=demo-list<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-list.js`
   이름 검색(띄어쓰기 무시·포커스 유지)·구분 필터 AND·위험도+가나다/가나다 정렬·요약 = 표시 인원·검색 중 서버 요청 0 (26항목)
10. PC 담당 코치 탭·수강/상담 회원 전환 (12-18): `PLATFORM=1 PROJ=demo-lead<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-lead.js` (26항목)
11. 수강권 삭제·수동 종료 (12-18): `PLATFORM=1 PROJ=demo-del<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pass-del.js` (27항목). 서버 단위: functions/test/pass-del.test.js
12. 회원 계정·링크 → 회원앱 탭 (12-19): `PROJ=demo-appacct<새 이름(소문자)> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-appacct.js`
   과제 탭 = 체크표·등록된 과제·과제 추가 + 바로가기 1줄(계정·이용·링크·오늘과제 문구 DOM 0) · 과제 등록/체크/수정 · 회원앱 탭 같은 회원 ID 선택 → 로그인(발급·새 비밀번호·끄기)·이용 상태(정기 알림·정지·해제)·최신 주소 복사·처음 등록 안내 · 목록 즉시 갱신 · PC 1440 / 12.9" 패드 가로·세로 / 폰 390 (42항목)
13. 수강권 유효기간 기준표 (12-20): `PROJ=demo-pd<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-passdays.js`
   설정 탭 횟수-유효기간 표(기본 8·10·16·20·24·30회, 줄 추가·삭제·같은 횟수 거부·저장 유지) · 등록 화면 드롭다운 기본값·시작일 포함 만료일 계산 · 드롭다운/직접 입력/만료일 수정 뒤 횟수 바꿔도 유지 · 설정 기준으로 되돌리기 · 소진 후 자동 시작·이관 같은 규칙 (26항목)
14. 수강권 이용기간 수정·홀딩 연장 (12-20): `PROJ=demo-pp<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-period.js`
   '결제금액 수정' 옆 '이용기간 수정'(대표만) · 만료일 연장 → 목록·변경 이력(전후·사유·처리자) · 시작일 늦추면 옮겨질 수업 목록 확인 뒤 저장·되돌리면 다시 차감 · 홀딩 10일 → 만료일 +10 · 같은 날 해제 → 원래대로 · 강사 화면엔 버튼 없음 (18항목). 서버 단위: functions/test/pass-period.test.js (8개, 홀딩 전후 만료일 출력)
15. 고객 생년월일 (12-20): `PROJ=demo-dob<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-dob.js`
   PC 새 고객·회원 정보 수정 생년월일(선택) → 만 나이 자동(읽기 전용)·dob/age 같이 저장 · 나이만 있는 고객 수정해도 유지 · 미래 날짜 거부 · 생년월일 지우면 나이 직접 입력 · 모바일 수정 화면 만 나이 안내·저장 · 모바일 생년월일 없이 추가 (20항목)
16. 수강권 미결제(결제대기) (12-20): `PROJ=demo-pu<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-unpaid.js`
   신규·이관 등록의 결제 상태(결제 완료/미결제) · 목록 '미결제' 배지·예정 금액 · 매출현황 미결제 목록(매출 제외) · 결제 완료(결제일·수단·금액) → 결제일 달 매출 · 변경 이력(상태·금액·결제일·처리자) · 미결제로 되돌리기(사유) · 이관은 결제 완료 뒤에도 매출 제외 · 강사는 미결제 등록만, 결제 완료 버튼 없음 (21항목). 서버 단위: functions/test/pass-unpaid.test.js (6개)
17. 소급 수업일지 → 이후 배정 다시 계산 (12-20): `PROJ=demo-lr<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-lesson-redo.js`
   앞 수강권 기간 날짜로 소급 작성 → 저장 안내 '이후 수업 N건의 수강권 배정을 다시 맞췄어요' · 앞 수강권 넘치지 않음 · 자동 시작 수강권 시작·만료일 당김 · 급여 확정 달 막기 문구 (6항목). 서버 단위: functions/test/lesson-redo.test.js (6개)
18. 고객 목록 툴바 배치 (12-20): `PROJ=demo-lb<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-listbar.js` (SHOT=폴더 면 화면 저장)
   왼쪽 [이름 검색][구분][정렬] · 오른쪽 끝 [+ 고객 추가][오늘 과제 앱 푸시] 순서·정렬·간격 10px·푸시는 보조 버튼(누르면 패널만) · PC 1440 / 패드 1180·820 / 폰 390 넘침 없음 (34항목)
19. 고객 상세 탭 순서 (12-20): `PROJ=demo-tab<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-tabs.js`
   트레이닝 > 컨디션 > 통증 > 과제 > 기능평가 > 결과 리포트 > 수강권 · 처음 열면 트레이닝 · 탭마다 선택 1개·내용 · 다시 열어도 트레이닝 · 대표·강사 (25항목)
19. 수강권 수정 하나로 (12-20): `PROJ=demo-pe<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-pass-edit.js` (SHOT=폴더 면 화면 저장)
   '수정'(삭제 바로 왼쪽, 예전 결제금액 수정·이용기간 수정 버튼 없음) · 결제·이용기간·횟수 한 화면 · 횟수 바꾸면 잔여 전후·이미 차감된 수강권 주의 안내 · 저장 전 영향 표(잔여·시작·만료·상태) 확인 뒤 저장 · 이력 결제/이용기간/횟수 따로(같은 시각·사유·처리자) · 사용 횟수보다 적게 막기 · 결제만 바꾸면 확인 없이 저장 · 소진 → 다음 자동 시작 수강권 · 강사 화면 '수정' 없음 (23항목). 서버 단위: functions/test/pass-edit.test.js (7개)
20. 직전 수강권 조건 불러오기 (12-20): `PROJ=demo-prev<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-pass-prev.js` (SHOT=폴더 면 화면 저장)
   수강권 등록 화면 '직전 수강권 조건 불러오기'(기록 있을 때만, 누를 때만 반영) · 횟수·유효기간(홀딩 일수 뺀 원래 기간)·결제금액·결제수단·정산 예외·단가/비율(대표만) · 결제일·결제 상태·등록 방식·시작 방식·이력은 그대로 · 직전이 이관이어도 신규 결제는 결제일 달 매출 · 불러온 뒤 금액(콤마)·횟수·결제일·시작 방식 수정 · 강사는 단가/비율 없이 (30항목)
20. 대표 알림 정리 (12-20): `PROJ=demo-nt<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-notice.js` (SHOT=폴더 면 화면 저장)
   기본 접힘(최근 3건)·펼치기 · 알림마다 '✓ 확인'(서버 checked {at,by}, 원본 그대로) · 확인한 알림·종료(만료) 수강권 알림은 기본 목록에서 빠짐 · 삭제 알림은 확인 전·14일만 · '종료·확인 포함 전체 보기'(tread act list, 대표만)·확인 취소(unchecked 기록) · 모두 확인 뒤에도 보관 건수 그대로 · 회원 수강권 목록 만료=종료(만료)·이용 예정·현재 이용 중, 만료 수강권 변경 이력 조회 (19항목)
21. PC 스케줄 모바일 기준 (12-20): `GAS=1 PROJ=demo-pcsched<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-sched.js` (SHOT=폴더 면 일간·주간 화면 저장)
   날짜 바 '오늘'(일간 = 오늘 날짜, 주간 = 오늘 있는 주) · '전체' 누르면 기본 일간(강사별 세로 줄 시간표), 일간/주간 전환 보조 · '내 스케줄'은 주간 그대로 · 강사 색 = 모바일 paint/tints 같은 값(서버 강사 설정 color, 없으면 강사 순서대로 팔레트) · 색 바꾸면 PC 반영 (38항목)
22. 스케줄 취소·불참·변경 사유 (12-20): `GAS=1 PROJ=demo-sr<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-sched-reason.js` (SHOT=폴더 면 화면 저장)
   사전 취소·불참·변경 때 사유 코드(6개, 선택)+메모+보강 필요 · 이미 있는 홀딩·중단·수업일지 사유는 '연결'(참조만 저장) · 카드 상태 배지 옆 사유 요약 → 상세(원문·처리자·시각·차감·보강·정산·변경 이력) · 새 수업 등록은 그대로 · 일간에도 표시 · 모바일 같은 데이터·사유 칸 · 모바일 카드 사유 한 줄·사전 취소 흐리게·상세·홀딩 사유 연결 · 모바일 전체 시간표 취소 표시 · 같은 시간에 다른 수업 들어오면 취소 표시 가림(기록 보관) (38항목). 서버 단위: functions/test/sched-reason.test.js (4개)
23. 모바일 회원 상세 탭 순서 (12-21): `PROJ=demo-mt<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/m-tabs.js` — 트레이닝·컨디션·통증·과제·운동검사, 처음 열면 트레이닝, 탭마다 선택·내용, 대표·강사 (15항목)
   사전 취소·불참·변경 때 사유 코드(6개, 선택)+메모+보강 필요 · 이미 있는 홀딩·중단·수업일지 사유는 '연결'(참조만 저장) · 카드 상태 배지 옆 사유 요약 → 상세(원문·처리자·시각·차감·보강·정산·변경 이력) · 새 수업 등록은 그대로 · 일간에도 표시 · 모바일 같은 데이터·사유 칸 (23항목). 서버 단위: functions/test/sched-reason.test.js (4개)
23. 고객 목록 머리글 클릭 정렬 (12-20): `PROJ=demo-sort<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-sort.js` (SHOT=폴더 면 화면 저장)
   이름(가나다↔역순)·구분(웰니스러버↔선수 먼저)·수강권(잔여 많은↔적은 순, 이용 중·예정 잔여 합)·수면의 질(낮은↔높은 순) · 누를 때마다 방향 전환 · ▲/▼·aria-sort · 상단 정렬 드롭다운과 같은 값 · 수강권 없음·수면 미입력은 늘 끝 · 필터·검색·다시 그리기 유지 · 서버 요청 0 · 12-21 최근 입력·피로·스트레스·통증·7일 평균 피로·상태(기본 = 상태 주의 먼저) 추가 (60항목)
24. 회원 관리 디자인 v2 (12-21): `PROJ=demo-ds<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-ds.js` (SHOT=폴더 면 화면 저장)
   BODY OFF GYM·ADMIN/COACH 배지 · 회원 관리 = main.ds·넓은 화면(다른 탭·회원 상세는 예전) · 오늘의 컨디션(좌)·확인할 사항(우) 같은 줄, 820 이하 위아래 · 확인할 사항(통증·과제 늘, 주의·수업 확인·시합 있을 때만) 펼치기 = 예전 알림 띠 버튼 · 상태 숫자 → 그 상태만·두 번 누르면 해제·표시 인원 · 날짜 바 오늘·숨은 달력 칸 · 서버 요청 0 · 390 넘침 없음·회원명 칸 고정 · 강사 화면 (38항목). pc-listbar 는 새 배치(회원 추가 = 제목 줄)로 바꿈
24. 수강권 잔여 횟수만큼 반복 일정 (12-21): `GAS=1 PROJ=demo-sc<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-sched-count.js` (SHOT=폴더 면 화면 저장)
   등록 방식 '매주 반복 · 수강권 잔여 횟수만큼'(정규만, 서비스·체험·개인일정은 막고 안내) · 차감 순서 수강권 표 · 미리 보기(생성 예정 횟수·최종 종료일·수강권별 배정·만료일 뒤 안내) · 휴무·겹침 건너뛰기/빼기 · 미리 본 뒤 바뀌면 CHANGED → 새 미리 보기 · 종료일 자동 · 모바일 같은 흐름 (27항목). 서버 단위: functions/test/sched-count.test.js (6개)
24. 일정 등록 간소화·반복 예약 (12-21): `GAS=1 PROJ=demo-sc<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-sched-count.js` (SHOT=폴더 면 화면 저장)
   유형→회원(잔여 한 줄)→1회/반복→날짜·시간→반복 요일(버튼)→반복 횟수(잔여 전체/직접 입력)→고급 설정(접힘)→메모 · 오른쪽 예약 요약 자동 갱신 · 수강권 1개/여러 개/이용 예정/서비스/기존 예약/휴무·중복/만료 초과(저장 전 확인)/직접 입력/잔여 0/취소 후 재등록 · 차감 없음 · 모바일 하단 고정 버튼·두 번 눌러도 한 번·PC 동기화 (37항목). 서버 단위: functions/test/sched-count.test.js (6개)
25. 운동사전 개편 (12-21): `PROJ=demo-exlib<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-exlib.js` (SHOT=폴더 면 화면 저장)
   PC 목록 35%·상세 65%·목록만 스크롤 · 검색(운동명·영문명·근육명·키워드)·전체/즐겨찾기/최근 사용·부위/유형/난이도(기초·초급·중급·고급, 예전 기초 표시만 기초) · 강사별 즐겨찾기(pref 문서) · 영상 = 유튜브 주소만·썸네일·누를 때만 플레이어·없으면 ＋ 영상 연결 · 기본 운동 수정 = baseOf 문서 · 추가·삭제(숨김, 지난 처방 그대로) · PC 과제 고르기 → 자동 입력 → 회원 맞춤 수정 → 원본 그대로 → 원본 고쳐도 과제 그대로 → 회원앱 · 모바일 과제 고르기(탭·부위·난이도·최근 사용 기록) · 검색·필터 서버 요청 0, 저장 읽기 = 기존 저장과 같음 (58항목)
26. PC 스케줄 시간표 개편 (12-21): `GAS=1 PROJ=demo-sg<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-sched-grid.js` (SHOT=폴더 면 화면 저장)
   제목·내 스케줄/전체·일정 설정 드롭다운(휴무·회의·운영 시간, 강사는 휴무만)·＋ 일정 추가 · 주간 월~일 같은 너비·운영 시간 세로축·30분 보조선·머리글 고정·오늘 노란 강조·현재 시간선 오늘만·열면 지금 시간대 · 빈 칸 노란 점선 → 날짜·30분 시간·강사 자동 패널(시간표 밀지 않음, 좁으면 떠 있는 패널) · 카드 위치·높이 비례·유형 색·취소선 · 반복 등록·이후 전체 수정·사전 취소 · 휴무 회색·조정 필요·회의 카드·운영 시간 밖 회색 · 일지 미작성 주황/완료 ✓/예정 없음·미작성 목록·수업일지 열기 · 빈 시간 보기 · 전체 일간 강사 열·강사 추가 열 확장·가로 스크롤 시간축 고정·주간 유지 · 이동 중 서버 요청 0 · 강사 권한 · 1280/1024/820/390·터치 (70항목). pc-sched·pc-sched-reason 은 새 카드(.sc)·드롭다운에 맞춤
26. 수강권 페이지 개편 (12-21): `PROJ=demo-ph<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-passhub.js` (SHOT=폴더 면 화면 저장)
   제목 = 회원관리 크기·굵기 · [수강권 현황 | 🔒 매출현황] · ＋ 수강권 등록(회원 검색 → 기존 등록 화면) · 도움말(?) · 현황 카드 5개 숫자 = 기준대로 센 값·누르면 그 회원만·다시 누르면 전체·선택만 버터 · 잔여 3회 이하 오렌지·D-n 배지·상태 배지 색 · 재등록 확인 필요(잔여 3회 이하 + 다음 수강권 없음) · 이름 검색(포커스 유지)·담당 강사·상태·정렬 3가지 · 서버 요청 0 · 대표 알림 한 줄 → 펼치면 예전 표·개별 확인 · 줄 → 오른쪽 상세 패널(전체 수강권·총 잔여·관리 버튼·변경 이력·홀딩 저장/해제·회원 상세) · 매출현황 비밀번호 전 tsales 0·틀리면 안 열림·탭 다시 열면/다른 메뉴 다녀오면 잠김 · 1180/1024/820/390 넘침 없음 · 강사: 매출·대표 알림·강사 필터 없음, 수정·삭제 없음 (48항목). 예전 수강권 시험(pc-pass·pc-notice·pc-pass-edit·pc-unpaid·pc-period·pc-passdays·pc-pass-prev·pass-del·pay-ov)은 표 줄 → 상세 패널 '회원 상세'로 들어가게 맞춤
   12-21 2차: 현황 카드 밝게(흰 배경·연회색 테두리·구분선·높이 ≤ 90px)·6칸 같은 너비(재등록 확인 필요 = 카드, 툴바 버튼 없음)·0명 연한 회색·선택만 연한 버터 · 수강권 페이지 전환 탭 없음 · 매출현황 = 정산 페이지 [급여 정산 | 🔒 매출현황](기본 급여 정산, 비밀번호 전 tsales 0, 떠나면 잠김, 강사 탭 없음) · 강사 이름 = 설정 이름/강사 N(PC 6개 페이지에 staff1·step2·스탭2 없음) (54항목)
27. 모바일 스케줄 화면 개편 (12-21): `GAS=1 PROJ=demo-msv<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/m-sched-v2.js` (SHOT=폴더 면 화면 저장)
   상단 스케줄·오늘·설정·＋ · 탭 4개 · 설정 메뉴(대표 휴무·회의·공통 빈 시간·운영 시간 / 강사 휴무만) · 달력 테두리·날짜 칸 없음, 연월 누르면 달력, 7칸 같은 너비, 선택만 강조, 점, 스와이프 · '오늘 수업 N건'(개인일정·취소 제외) + 빈 시간 찾기 · 두 줄 카드·유형 칩 색(PC 기준)·다음 수업(오늘·시작 전)·일지 완료 ✓/미작성 주황·지난 수업 톤 다운·개인일정 회색·사전 취소 흐리게 · 별도 수정 버튼 없음, 카드 → 상세(일지·수정·취소) · 빈 시간 구간(지난 시간 숨김) → 날짜·시간 들어간 일정 추가 · 마지막 일정이 메뉴에 안 가림 · 전체 = 강사별 일간 시간표(시간축 고정·좌우 스크롤·시간 비례·빨간 현재 시간선 오늘만·1분 갱신) · 375/393/430 넘침 없음 (45항목). m-sched·pc-sched·pc-sched-count·pc-sched-reason 은 새 버튼(.svAdd)·카드(.svc)·시간표(.svbEv)에 맞춤
   12-21 3차: 표 머리글 정렬(회원명·담당 강사·상태·잔여 횟수·만료일) — 누를 때마다 방향 전환·▲/▼·aria-sort·드롭다운 같은 값·값 없는 줄 끝·카드 필터 유지 (62항목)
26. 강사 계정 권한 교차 검증 (12-21): `PLATFORM=1 PROJ=demo-perm<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/perm.js`
   대표·강사 A(step1)·강사 B(staff2) 서버 API 교차(담당 회원·기록·수강권·회원앱·정산 본인만, 다른 강사 회원 조회·수정·푸시·발급·수업일지·예약 거절, 매출·알림·강사 설정·급여 설정 거절) · 스케줄 = 다른 강사 일정 보임(메모 없음)·수정/취소/삭제 거절 · PC 같은 창에서 대표→A→B→대표 전환 = 회원관리·회원앱·정산·수강권 각 계정 것만, 선택 상태 초기화, 로그아웃 서버 요청 0 · 모바일 같은 전환 (107항목)
20. 회원앱 유예 종료일 변경·유예 재설정 (12-21): `PROJ=demo-ag<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-appgrace.js` (SHOT=폴더 면 화면 저장)
   유예 중 '유예 종료일 변경'(기본 종료일 안내·앞당기기·늦추기·사유·이력) · 기본으로 되돌리기 · 유예가 끝나 자동 정지 → '유예 재설정'(확인 창, 기본값 오늘 + 센터 유예일) → 바로 유예 · 환불 완료·대표 정지는 버튼 없음(각자 해제) · 강사 서버 거부 (24항목). 시험 서버 /run(서버 함수 실행)으로 지난 날짜 수강권 준비. 서버 단위: functions/test/access.test.js 10번
26. 수업 문의·회원 확인·정산 흐름 (12-21): `PROJ=demo-lf<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/lesson-flow.js` (SHOT=폴더 면 화면 저장)
   PC 확인할 사항 '수업 문의 답변 필요'(빨강·머리글 알림) · '회원 수업 확인 알림'(담당 강사, 모두 읽음 = 서버 1개 값) · '회원 미확인 수업 (참고)'(회색·머리글 알림 제외·일괄 재알림 없음) · 모바일 홈 알림·메모 탭(메모함) 같은 건수 · PC 모두 읽음 → 모바일 0 · 문의 → 차감 정정 → 수정 이력 PC·모바일 (23항목). 서버 단위: functions/test/lesson-flow.test.js (6개, 시험 시계로 자정·월 전환 재현)
26. 회원앱 페이지 정리 (12-21): `PLATFORM=1 PROJ=demo-appview<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-appview.js` (SHOT=폴더 면 화면 저장)
   제목 줄 = 다른 메뉴와 같은 크기·굵기·위치 · 긴 설명 → ? 도움말 · 기본 유예기간 오른쪽 보조 글 · 필터 전체·유예 중·정지·홀딩·미발급·알림 꺼짐 · 수강 종료일·유예 종료일 · '종료 유예' → '유예 중'(PC 표기만, 서버·모바일 그대로) · 미발급 = '발급 전'(발급하면 열릴 상태) · 정기 알림 = 실제 작동 칩(서버 accessRegularOk_ 와 같은 규칙, 기기 없으면 알림함에만) · › 상세 · 좌우 분할 상세 같은 표기 · 강사 본인 회원만 · 1180/1024/820/390 넘침 없음 · 필터·도움말 서버 요청 0 · 2차: 머리글 정렬 회원명·이용 상태·회원번호·수강 종료일·유예 종료일(누를 때마다 방향, 값 없음·미발급 끝, 필터 바꿔도 유지, 서버 요청 0) · 12-23 대표 담당 강사 드롭다운(회원 관리 강사 탭 순서·인원, 필터·정렬과 같이, 강사 화면 없음) (68항목)
26. 상담 진행 단계 단순화 (12-21): `PLATFORM=1 PROJ=demo-ls<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-lead-stage.js` (SHOT=폴더 면 화면 저장)
   진행 단계 = 체험 PT 예정·보류(새 기록·수정, PC·모바일·서버) · 예전 '상담 중'·'체험 PT 완료' 기록은 데이터·표시 그대로, 다시 기록할 때 기본 선택만 체험 PT 예정/보류 · 상담일: 체험 PT 예정이면 앞으로의 날짜(1년 안), 보류는 오늘까지(BAD_LEAD_DATE) · 최근 단계 = 마지막에 저장한 기록(새 기록 at, 미래 체험 예약일 뒤에 적은 보류가 위) · 보류 → 수강 회원 전환 · 모바일 같은 단계·순서 (28항목). pc-lead-add 의 단계 기대값도 2개로
27. 기존 상담 회원 보류 처리·배지 숨김 (12-21): `PLATFORM=1 PROJ=demo-lh<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-lead-hold.js` (SHOT=폴더 면 화면 저장)
   운영과 같은 이관 데이터(heldAsLead·fromClient·'체험 PT 완료') 준비 → '기존 체험PT' 배지 없음 · 대표 일괄 '모두 보류로 바꾸기'(tleadstage from) → 기존 기록 그대로 + '진행 단계 변경' 1건·이관 표시 그대로 · 목록/상담 기록 드롭다운으로 보류 ↔ 체험 PT 예정 바로 저장(행 안 펼침) · 상담 기록 더해도 fromClient 유지 → 전환 = 같은 회원 ID(이관 표시 빠진 기록도 heldAsLead 로) · 강사 한 명씩·본인만 · 모바일 같은 최근 단계 (23항목)
   (12-22) 상담 회원 삭제(대표만, tleaddel): 상담 기록 화면 '상담 회원 삭제' → 목록·모바일에서 빠짐, 서버엔 deleted {at,by,why} 표시로 보관·기존 체험PT 회원 문서 heldDeleted · 앞으로의 체험 예약 있으면 HAS_TRIAL · 지운 기록 수정 NOT_FOUND · 강사 버튼 없음/FORBIDDEN (pc-lead-hold 32항목)
28. 회원 검색 초성·연락처 (12-21): 단위 `node tools/e2e/ko-search.js` (공통 KO 코드가 team/shared/kosearch.js = PC = 모바일 같은지 + 초성·쌍자음·겹자음·섞인 입력·숫자·순위, 31항목)
   화면 `PROJ=demo-ks<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-kosearch.js` — PC 회원 관리·상담 회원·일정 회원 고르기·수강권 표·수강권 등록 회원 고르기·회원앱 탭, 모바일 회원 목록·상담·일정 회원 고르기 (21항목)
28. 상담 등록 + 체험 예약 시간 (12-22): `PLATFORM=1 PROJ=demo-lb<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-lead-book.js` — 체험 PT 예정 + 체험 예약 시간 → 상담 저장과 담당 강사 체험 예약(50분) 같이(tlead book) · 겹치면 BOOK_CONFLICT 로 둘 다 저장 안 함 · 보류면 시간 칸 꺼짐 · 시간 없으면 상담만 · 기존 상담 기록에도 · 모바일 같음 (11항목)
29. 지난 상담 기록 수정·삭제 (12-22): `PLATFORM=1 PROJ=demo-le<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-lead-entry.js` (23항목)

메모·문의 (12-22): `PROJ=demo-inb<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/inbox.js` (SHOT=폴더 면 화면 저장)
   PC 확인할 사항에서 문의/메모 따로 펼쳐 처리(메뉴 없음) · 모바일 탭 분리·필터 → 모바일 '확인' → PC 자동 반영 → PC 답장 → 모바일 자동 반영 → 이력에서 확인/답장 구분 → 회원이 고치면 다시 미확인 → 수강권·일지·정산 값 그대로

과제 순서 편집 (12-22): `PROJ=demo-to<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/task-order.js` (SHOT=폴더 면 화면 저장)
   버튼 없이 손잡이를 끌어 놓으면 바로 저장(PC·모바일 360 터치) → PC·모바일·회원앱 같은 순서, 모바일 손잡이 밖은 스크롤만·화면 끝 자동 스크롤, PC 키보드 ↑↓, 저장은 order 만 patch(내용·기간 그대로), 지운 뒤 추가한 과제는 맨 끝, 담당 아닌 강사 막힘

모바일 회원 목록 횟수 칩 (12-22): `PROJ=demo-oc<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/m-owner-count.js` (SHOT=폴더 면 화면 저장)
   대표 처음 값 = 대표 담당 · 전체 회원 = 강사 이름 · N회 · 강사 한 명/강사 계정 = N회만 · 강사 화면에도 월 이동 줄 (15항목)
회원 상세 월별 보기 (12-22): `PROJ=demo-cm<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/cond-month.js` (SHOT=폴더 면 화면 저장)
   13개월치 가상 기록 — 회원 메모·날짜별 기록·통증 로그 위의 ‹ 월 › 로 고른 달만(기록이 있는 달끼리, 달 바로 고르기, 건수·미확인) · 미확인 맨 위 고정 · 그래프 최근 14회/이번 달/3개월/전체 · PC·모바일 같은 코드(team/shared/monthlog.js)·같은 숫자 · 보기만으로 저장 요청 없음·기록 그대로
27. 강사 순서 (12-22): `PLATFORM=1 PROJ=demo-so<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/staff-order.js` (SHOT=폴더 면 화면 저장)
   스케줄 강사 순서 = 강사 설정 순서(대표 먼저·강사 번호순) · tslotOrder(대표만, 빠진/없는 강사 CHANGED) · 번호 다시 매김·로그인·권한·색 그대로 · PC 강사 설정 손잡이 끌기/키보드 ↓ → 바로 저장·줄 안 펼쳐짐 · PC 스케줄 전체 칩·줄 순서 · 모바일 강사 설정 손잡이 끌기 → 모바일·PC 스케줄 같은 순서 (33항목)
28. 추이 그래프 B안 (12-22): `PROJ=demo-tc<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/trend-chart.js` (SHOT=폴더 면 화면 저장)
   컨디션·부위별 통증 차콜 카드, PC·모바일 같은 코드(MLOG.chart) · 기록 0/1/2/30건 · 직선 2px·빈 원 2.5px·미입력은 건너뜀 · 최근 값·직전 대비 · 켜고 끄기(마지막 하나 유지) · 말풍선 · 기간 4가지 · 폭 320~1440 넘침 없음
30. 상담 회원 표 머리글 정렬·최근 상담 칸 (12-22): `PLATFORM=1 PROJ=demo-ls<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-lead-sort.js` (14항목)
31. 상담 회원 체험 수업 결제·매출현황 (12-23): `PLATFORM=1 PROJ=demo-lp<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-lead-pay.js` (21항목)
- 이관 때 남은 횟수 고치기 (12-23): `PROJ=demo-ml<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-mig-left.js` : 이관 잔여를 잘못 적은 수강권을 수강권 수정 '이관 때 남은 유료 횟수'로 고치면 used0 만 바뀜 · 잔여 5→6 · 총 횟수·결제금액·오늘 수업 회당 기준 그대로 · 확인 단계·이력 · 강사 거부 · 신규 수강권 무시 (13항목)
- 월간 취소 건수·대표 강사별 월별 (12-23): `GAS=1 PROJ=demo-ms<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/sched-month-staff.js` (SHOT=폴더 면 화면 저장) — PC 숫자(완료·예정·취소·미작성), 강사 칩·비교 표·강사 달력, 강사 계정 예전 그대로, 모바일 변경 없음, 보기 전후 예약·수강권·정산 같음 (21항목)
- 개인일정 기간·종일 (12-24): `GAS=1 PROJ=demo-span<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pc-sched-span.js`, 같은 서버에서 `node tools/e2e/m-sched-span.js` (SHOT=폴더 면 화면 저장) — 시작~종료 날짜·종일(개인일정만), 겹치는 날 제외, 일간·주간·월간 표시, 월간 이어진 막대, 이 날짜만/전체 기간 수정·삭제 (28 + 13항목). 서버 단위: functions/test/sched-span.test.js (8)
- 정산 예외 표시·집계 (12-24): `PAY_FROM=<지난달> PROJ=demo-exc<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/pay-exc.js` (SHOT=폴더 면 화면 저장) — 칩(대표·강사 같게) · 사유는 대표만 · 수강권 필터 포함/제외/만 보기와 현황 카드 그대로 · 일반 + 예외 = 수업 금액 합 · 스케줄에는 칩 없음(12-24) · 강사 응답·화면에 사유·단가/비율 없음 · 모바일 같은 값
- 시험 날짜·시간대 주의 (12-24): 화면 시험은 `TZ=Asia/Seoul` 로 돌려요. UTC 컴퓨터에서 한국 0~9시에 돌리면 브라우저 날짜가 서버보다 하루 늦어 pc-passhub 가 홀딩 해제에서 멈춰요. pay-regress 는 1월 수업까지 보므로 2027-01-08 뒤(또는 서버 시계를 그 뒤로, vm 안 Date 까지)에만 끝까지 통과해요 (오늘 수업은 다음 날 0시 집계, 12-21).
- 회원앱 PC 에서 휴대폰 크기 (12-24): `PROJ=demo-frame<새 이름> node tools/e2e/server.js hosting/out/team` + 회원앱 8091 → `node tools/e2e/club-frame.js` (SHOT=폴더 면 화면 저장) — PC 1440·1920·태블릿 820 의 앱 영역 430px 가운데, 글자·폭·위치 = 휴대폰 430, 하단 메뉴·팝업·뒤 어두운 막·알림·리포트가 앱 영역 안, 휴대폰 360·393·430 은 화면 전체 폭
28. 모바일 전체 시간표 가독성 (12-24): `GAS=1 PROJ=demo-gl<새 이름> node tools/e2e/server.js hosting/out/team` → `node tools/e2e/m-board-glance.js` (SHOT=폴더 면 화면 저장)
   강사 칩: '모두'일 때 누르면 그 강사 열로 가로 이동(스냅)·필터 그대로, 같은 칩 한 번 더 = 그 강사만 · 시간표를 손가락으로 내리면 위쪽 접힘(날짜 한 줄 ‹ ›), 날짜 줄·맨 위로 올리면 펼침, 프로그램 스크롤(일정 끌기 자동 스크롤)로는 안 접힘 · 한눈에 보기(1시간 줄 × 강사 열, 가로 넘침 없음, 카드 수 같음, 종일 줄, 30분 시작은 칸 아래쪽, 2건 칸 = 목록, 칸 → 상세, 회의 한 줄, 휴무 빗금, 현재 시간선 오늘만, 다시 열어도 기억) · 375/430/1024 (35항목)
