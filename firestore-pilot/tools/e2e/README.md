# 화면 시험 (에뮬레이터)

1. Firestore 에뮬레이터 켜기 (포트 8085)
2. `API_URL=http://127.0.0.1:8090/api sh hosting/build.sh demo`
3. `PROJ=demo-pc node tools/e2e/server.js hosting/out/team` (가상 회원 30명 자동 생성)
4. `node tools/e2e/pc-pass.js` : PC 수강권 관리 전체 흐름 + 부분 갱신 합친 결과 = 다시 받은 결과
5. `node tools/e2e/m-lite.js` : 모바일 목록 요약 → 회원 열면 상세 받기 (먼저 p04 에 오래된 기록을 넣어 두면 차이가 보여요)
