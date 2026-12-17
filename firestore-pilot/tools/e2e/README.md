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
