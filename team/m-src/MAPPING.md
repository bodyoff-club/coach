# 모바일(v37) ↔ 기존 데이터 연결표 (작업 메모)

빌드 방식(계획): v37 원본 HTML 은 그대로 두고, build 스크립트가 v37 스크립트를 `<script type="text/plain">` 로 바꾼 뒤
로그인(all + tall) 후 BOOT 데이터를 만들어 실행. 데모 상수(names, people, data, msgs, crew, slots 등)를 BOOT 값으로 치환.
저장은 saveForm 의 `o.by='코치';if(idx>=0)a[idx]=o;else a.push(o)` 직후 훅에서 기존 형식으로 batch.

| v37 | 기존 탭 · 필드 |
| --- | --- |
| names[i], people[i] {name, kind, goal, sex, age, note, number, coach, dob} | clients {name, type, sport, sex, age, note, owner, dob(신규)} + creds(회원번호) |
| own(i) / crew[c] / tints / live / defaults | clients.owner(슬롯 코드) ↔ staff 목록 인덱스, tall.staff(alias, color, stopped, defName) |
| m.c {d, x 수면, y 피로, z 스트레스, by} | checkins id=cid_date {date, sleep, fatigue, stress, by('client'이면 회원)} |
| msgs[i] / answers[i] / 메모 탭 | msgs {date, text, read, reply, replyAt} id=cid_date |
| m.l {d, name, sets, rpe, min, vas, area, comment, hours, sleep, diet, food, status, kind, use, salary, reason} | training id=cid_date {date, ex, sets, rpe, mins, vas, painNote, coachMemo, sleepH, sleepQ(g/m/b), diet(o/p/x), dietMemo} + 신규 status/kind/use/salary/reason/coach/gen |
| m.p {d, name, v, state 대기/반영} | pains id=cid_region {regionId, vas, symptoms, memo, hist[{d,v,s,m}]} + selfpain(회원 입력, 확인 전=대기) · v37 부위 id → PAIN_IDS + 앞/뒤(d) |
| m.a {name, d 시작, end, sets, reps, days '0123456'(월=0), note, feel, stop, video, log{date:bool}} | tasks {name, how, feel, stop, video, days[], start, end, sets, dose, order} + tlogs id {taskId, date, setsDone, done} (DAYS 기준 확인 필요) |
| m.f 기능검사 (v0..v23 + axisScores 수동) | assessments + Calc keyScores (Q5-A: 기존 검사 세트 입력으로 교체, 수동 점수 삭제) · 발행 = apub |
| m.h 심폐 {d, type 0/1/2, v, goal, vo2, zones…} | assessments 의 달리기 항목(TESTS no.17, runCalc) |
| 상태 색 level() | v37 고정 기준 → Q14 답 전까지 보류(추천: 기존 TH) |
| 회원번호 발급 issue() | op 'cred' |
| 안내문 memberURL | siteUrl(CUSTOMER_SITE) |
