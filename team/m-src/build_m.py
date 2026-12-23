#!/usr/bin/env python3
"""v37 시안(m-src/v37-original.html)에서 실제 모바일 화면(public/m/index.html)을 만들어요.

- 디자인(CSS·마크업)은 그대로 두고, 시안 전용 요소(배경 비교 막대, 시안 안내 줄·창)만 빼요.
- v37 스크립트는 바로 실행하지 않고 <script type="text/plain" id="v37src"> 에 넣어 두었다가
  로그인 뒤 team.js 가 실행해요. 샘플 데이터는 team.js 가 지우고 서버 데이터로 채워요.
- 고정 날짜(2026-12-15)·'대표=3번' 같은 시안 값은 서버 값(TEAM.today, TEAM.adminIdx)으로 바꿔요.
사용: python3 build_m.py <public/m 폴더> <Apps Script exec 주소> <test|prod>
"""
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
out_dir = Path(sys.argv[1])
api = sys.argv[2]
env = sys.argv[3] if len(sys.argv) > 3 else 'test'

html = (HERE / 'v37-original.html').read_text(encoding='utf-8')


def sub1(old, new, text, count=1):
    n = text.count(old)
    if n != count:
        raise SystemExit(f'변환 실패: {old[:60]!r} 가 {n}번 있어요 (예상 {count})')
    return text.replace(old, new)


# ── 마크업: 시안 전용 요소 제거 ──
html = re.sub(r'<div id=compare>.*?</div>', '', html, count=1, flags=re.S)
html = sub1('<div class=foot>가상 회원 시안 · 새로고침 시 초기화 · 실제 전송 없음</div>', '', html)
html = re.sub(r'<dialog><h2>코치 시안</h2>.*?</dialog>', '', html, count=1, flags=re.S)

# ── 스크립트 분리 ──
start = html.index('<script>')
end = html.rindex('</script>')
js = html[start + len('<script>'):end]
head, tail = html[:start], html[end + len('</script>'):]

# 맨 앞 const → let (team.js 가 값을 바꿀 수 있게)
js = re.sub(r'(?m)^const ', 'let ', js)
js = sub1("let D='2026-12-15',", 'let D=TEAM.today,', js)
js = sub1("<span class=grow>12월 15일 화요일</span>", "<span class=grow>'+TEAM.dateLabel+'</span>", js)
js = sub1("'<p class=demoNote>시안 · 2026.12.15 기준 · 새로고침하면 초기화</p>'+", '', js)
js = sub1('me=()=>admin?3:acting', 'me=()=>admin?TEAM.adminIdx:acting', js)
js = sub1('filter(index=>index!==3)', 'filter(index=>index!==TEAM.adminIdx)', js)
js = sub1('if(!admin||c===3)return', 'if(!admin||c===TEAM.adminIdx)return', js, 2)
js = sub1("c===3?'대표 직속'", "c===TEAM.adminIdx?'대표 직속'", js)
js = sub1('scheduleView(admin?3:1)', 'scheduleView(admin?TEAM.adminIdx:1)', js)
# 저장 훅: 로컬 배열에 넣기 전 값을 기억하고, 넣은 뒤 서버에 기존 형식으로 저장
# [12-23 진우님] 같은 회원 하루 두 번 수업: 그날 예약이 2건 이상이면 두 번째 수업일지도 따로 (team.js T.lessonRoom·T.slotLog, 서버 lessonRoom_ 와 같은 규칙)
js = sub1("if(z!=='a'){let j=a.findIndex(x=>x.d===o.d&&", "if(z!=='a'){let j=z==='l'&&TEAM.lessonRoom&&TEAM.lessonRoom(u,o.d,idx,o.kind)?-1:a.findIndex(x=>x.d===o.d&&", js)
js = sub1("init(b.i);t=1;day=b.d;idx=m.l.findIndex(o=>o.d===day);edit='l'", "init(b.i);t=1;day=b.d;idx=TEAM.slotLog?TEAM.slotLog(b,m.l):m.l.findIndex(o=>o.d===day);TEAM.slotBk={id:b._id,i:b.i,d:b.d};edit='l'", js)
js = sub1("viewEntry('+o.i+','+data[o.i].l.findIndex(x=>x.d===o.d)+')", "viewEntry('+o.i+','+data[o.i].l.findIndex(x=>o._id?x._id===o._id:x.d===o.d)+')", js)
js = sub1("o.by='코치';if(idx>=0)a[idx]=o;else a.push(o)", "o.by='코치';TEAM.prev=idx>=0?a[idx]:null;if(idx>=0)a[idx]=o;else a.push(o)", js)
js = sub1("edit='';idx=-1;show('시안에 저장했어요')}", "TEAM.persist(z,o,u);edit='';idx=-1;show('저장하는 중이에요…')}", js)
# 과제 주간표: 시안은 오늘(12/15)이 화요일이라 '오늘-1일'을 월요일로 썼어요 → 실제 이번 주 월요일
js = sub1('let dates=seq(7).map(j=>add(D,w*7-1+j))', 'let dates=seq(7).map(j=>add(D,w*7-(new Date(D).getUTCDay()+6)%7+j))', js)
# 컨디션·통증 탭 (12-22): 추이 그래프(TEAM.condTrend·painTrend), 메모·날짜별 기록·통증 로그는 위에서 고른 달만 (공통 코드 MLOG)
js = sub1("chart(a,['x','y','z'],['수면의 질','근육 피로','스트레스'])+box(fold('날짜별 전체 기록 · '+a.length+'회',table(['날짜','수면','피로','스트레스',''],a.map((x,j)=>[md(x.d)+' '+x.by,x.x,x.y,x.z,change('c',j)]))))+title('메모 기록',", "TEAM.condTrend(a)+title('회원 메모',", js)
js = sub1("box((msgs[u]?'<small>12/14 · 회원</small><p>'+msgs[u]+'</p><p class=muted>'+(answers[u]?'답장 · '+esc(answers[u]):'답장 대기')+'</p><hr>':'')+older(u))", "TEAM.memoHistory(u)+TEAM.condLog()", js)
js = sub1("box('<h2>부위별 추이</h2><p>'+parts.map((x,j)=>bt(esc(x),'part=m.p['+a.indexOf(a.find(y=>y.name===x))+'].name;draw()',x===part?'mini hot':'mini')).join(' ')+'</p>'+chart(hist.filter(x=>x.state==='반영'),['v'],['반영한 통증 VAS'])+hist.map(x=>'<div class=more>'+row(md(x.d)+' · '+x.v+'점',change('p',a.indexOf(x)))+'<small>'+x.by+' · '+x.state+'</small><p>'+esc(x.note)+'</p></div>').join(''))", "TEAM.painTrend(parts,hist)", js)
js = sub1("function openMember(i){init(i);", "function openMember(i){MLOG.reset();init(i);", js)
# 수업 유형에 '일반 운동기록'(차감·급여 미반영) 추가 — PC 와 같은 4가지 구분
js = sub1("options('수업 유형','kind',['정규 PT','서비스','체험 PT'],o.kind||'정규 PT',true)", "options('수업 유형','kind',['정규 PT','서비스','체험 PT','일반 운동기록'],o.kind||'정규 PT',true)", js)
js = sub1("a.use.value=off?'':a.kind.value==='체험 PT'?'미차감':'차감';a.salary.value=off||a.kind.value==='서비스'?'':'인정'}", "a.use.value=off?'':a.kind.value==='체험 PT'||a.kind.value==='일반 운동기록'?'미차감':'차감';a.salary.value=a.kind.value==='일반 운동기록'?'제외':off||a.kind.value==='서비스'?'':'인정'}", js)
# 수업일지마다 회원 확인 상태(확인 대기·확인 완료·문의 접수)와 발행·재확인 요청 버튼
js = sub1("'))+'<p><b>'+esc(o.name)+'</b> '+esc(o.sets)+'</p><small>'", "'))+TEAM.lessonBadge(o)+'<p><b>'+esc(o.name)+'</b> '+esc(o.sets)+'</p><small>'", js)
# [12-22 진우님] 회원 앱 안내문 = PC 안내 글과 같은 14줄 → 상자도 한 번에 보이게
js = sub1("id=invite rows=6 readonly", "id=invite rows=14 readonly", js)
# 회원 안내 주소 = 서버 CUSTOMER_SITE
js = sub1('let memberURL=location.origin+location.pathname', 'let memberURL=TEAM.siteUrl', js)
# 시안 마지막 데모 줄 + 첫 그리기(로그인 뒤 team.js 가 그려요)
js = sub1("people[0].dob='1989-12-15';\nlastPass(0).method='카드';lastPass(1).method='현금';\ndraw()\n", '', js)
# 스케줄: 운영 시간(08:00–22:00 고정) → 대표가 정한 센터 운영 시간 (평일·주말)
js = sub1('start=Math.floor(Math.min(480,...rows.map(x=>x.a))/60)*60,end=Math.ceil(Math.max(1320,', 'start=Math.floor(Math.min(TEAM.hs(chosen),...rows.map(x=>x.a))/60)*60,end=Math.ceil(Math.max(TEAM.he(chosen),', js)
js = sub1('ranges=freeTimes(busyTimes(me(),d),480,1320)', 'ranges=freeTimes(busyTimes(me(),d),TEAM.hs(d),TEAM.he(d))', js)
js = sub1('ranges.filter(([a,b])=>Math.min(1320,b)-a>=50).map(([a,b])=>bt(clock(a)+\'–\'+clock(Math.min(b,1320))', 'ranges.filter(([a,b])=>Math.min(TEAM.he(d),b)-a>=50).map(([a,b])=>bt(clock(a)+\'–\'+clock(Math.min(b,TEAM.he(d)))', js)
js = sub1('const free=freeTimes(busy,480,1320).map(([a,b])=>[a,Math.min(b,1320)])', 'const free=freeTimes(busy,TEAM.hs(d),TEAM.he(d)).map(([a,b])=>[a,Math.min(b,TEAM.he(d))])', js)
js = sub1("<p>내 스케줄 · 7일간 · 08:00–22:00<br>", "<p>내 스케줄 · 7일간 · '+TEAM.hoursLabel()+'<br>", js)
js = sub1("<p>활성 코치 전원 · 7일 · 08:00–22:00</p>", "<p>활성 코치 전원 · 7일 · '+TEAM.hoursLabel()+'</p>", js)
# [12-18 진우님] 회원관리 목록 제목: 위 담당 코치 칸에 이미 '대표 직속 21명'이 있으니 아래는 '회원 21명' (어느 강사를 골라도 같게)
js = sub1("(admin?staffCaption(ownerFilter)+' ':'내 회원 ')+base.length+'명'", "(admin?'회원 ':'내 회원 ')+base.length+'명'", js)
# [12-22 진우님] 등록된 과제: 이름 왼쪽 손잡이를 끌어 순서 바꾸기 (team.js T.ord*)
js = sub1("m.a.map((x,j)=>box(row(esc(x.name),'<span class=pill>'", "m.a.map((x,j)=>TEAM.ordRow(x,row(TEAM.ordH()+esc(x.name),'<span class=pill>'", js)
# [12-22 진우님] 회원 목록 횟수 칩(고른 달 수업일지 수): 대표가 '전체 회원'을 볼 때만 '강사 이름 · N회', 강사 한 명을 골랐거나 강사 계정이면 'N회'만
js = sub1("(admin?'<span class=ownerchip style=\"background:'+tints[own(i)]+'\">'+esc(crew[own(i)])+' · '+data[i]", "('<span class=ownerchip title=\"'+labelMonth()+' 수업\" style=\"flex:none;background:'+tints[own(i)]+'\">'+(admin&&ownerFilter<0?esc(crew[own(i)])+' · ':'')+data[i]", js)
js = sub1(".length+'회</span>':'')+", ".length+'회</span>')+", js)
# 강사도 횟수가 몇 월 것인지 보이게 월 이동 줄을 같이 보여 줘요
js = sub1("(admin&&page===1&&!consulting?monthbar():'')", "(page===1&&!consulting?monthbar():'')", js)
# 대표의 담당 코치 칸 처음 값 = 대표 (로그인 때는 team.js start). 강사 화면 미리보기에서 돌아올 때·권한 중지 뒤에도 대표부터
js = sub1("admin=v;detail=-1;ownerFilter=-1;", "admin=v;detail=-1;ownerFilter=v?me():-1;", js)
js = sub1("refreshNames();ownerFilter=-1;stack=[];draw();settings()}", "refreshNames();ownerFilter=me();stack=[];draw();settings()}", js)
# [12-22 진우님] 메모·문의 탭: 문의(수업일지와 연결)와 메모를 따로, 미확인 배지 (team.js T.inboxPage)
js = sub1("page===3?'<h1>회원 메모</h1>'+Object.keys(msgs).filter(i=>own(i)===me()).sort((a,b)=>!!answers[a]-!!answers[b]).map(memo).join(''):", "page===3?TEAM.inboxPage():", js)
js = sub1("['홈','회원','수업기록','메모','스케줄'][n]+'</button>'", "['홈','회원','수업기록','메모·문의','스케줄'][n]+(n===3?TEAM.inbBadge():'')+'</button>'", js)
js = sub1("<span class=grow>답장할 메모</span>", "<span class=grow>확인할 메모</span>", js)
# [12-21 진우님] 상담 진행 단계 = '체험 PT 예정'·'보류' 2가지. 예전 '상담 중'·'체험 PT 완료' 기록은 그대로 보여 주고, 다시 기록할 땐 가까운 단계를 골라 둬요
js = sub1("let stages=['상담 중','체험 PT 예정','체험 PT 완료','보류']", "let stages=['체험 PT 예정','보류'],stageNow=s=>({'상담 중':'체험 PT 예정','체험 PT 완료':'보류'})[s]||s", js)
js = sub1("p.history.push({date:add(D,-4),stage:stages[0],", "p.history.push({date:add(D,-4),stage:'상담 중',", js)
js = sub1("stage:stages[j%2?2:1],", "stage:j%2?'체험 PT 완료':'체험 PT 예정',", js)
js = sub1("function timeline(i){return (people[i]?.history||[]).map(x=>'<div class=entry><small>'+x.date+' · '+x.stage+'</small>", "function timeline(i){return (people[i]?.history||[]).map(x=>'<div class=entry><small>'+(x.date||'-')+' · '+x.stage+(x.trial?' · 체험 '+x.trial:'')+'</small>", js)
js = sub1("(x===p?.history[0]?.stage?'selected':'')", "(x===stageNow(p?.history[0]?.stage)?'selected':'')", js)
# 상담일: '체험 PT 예정'이면 체험 예약일(앞으로의 날짜, 1년 안)도 고를 수 있어요. 보류는 오늘까지 (서버도 같은 규칙)
# [12-22 진우님] 상담일(오늘까지)과 체험 예약 날짜·시간을 따로 (체험 날짜·시간은 '체험 PT 예정'일 때)
js = sub1("placeholder=\"운동 목표, 희망 시간, 체험 내용\"></textarea></label><button class=btn>상담 기록 저장</button>", "placeholder=\"운동 목표, 희망 시간, 체험 내용\"></textarea></label><small class=muted style=\"display:block;margin:-4px 0 10px\">상담일은 상담한 날(오늘까지)이에요. 체험 PT 예정이면 체험 예약 날짜·시간을 고르면 스케줄에 체험 예약이 같이 잡혀요. 수업 뒤 등록하지 않으면 보류로 기록하고, 등록하면 수강 회원 전환을 눌러 주세요.</small><button class=btn>상담 기록 저장</button>", js)
# [12-21 진우님] 회원 검색 = 초성(ㄱㅅㅎ·쌍자음)·부분 문자열·연락처/회원번호 숫자, 정확·앞부분 일치 먼저 (team.js 의 공통 KO, PC 와 같은 코드)
js = sub1("const searched=q?base.filter(i=>names[i].includes(q)):base;", "const searched=q?KO.order(base.filter(i=>KO.hit(q,names[i],[people[i].number])),q,i=>names[i],i=>[people[i].number]):base;", js)
js = sub1("list(orderedMembers(visible))", "list(KO.order(orderedMembers(visible),q,i=>names[i],i=>[people[i].number]))", js)
js = sub1("let ls=prospects().filter(i=>(admin?ownerFilter<0||ownerFilter===own(i):own(i)===me())&&names[i].includes(q))", "let ls=KO.order(prospects().filter(i=>(admin?ownerFilter<0||ownerFilter===own(i):own(i)===me())&&KO.hit(q,names[i])),q,i=>names[i])", js)
js = sub1("staffIds().filter(i=>names[i].includes(v.trim()))", "KO.order(staffIds().filter(i=>KO.hit(v,names[i],[people[i].number])),v,i=>names[i])", js)
# [12-22 진우님] 상담 기록: 체험 PT 예정 + 체험 예약 시간(선택) → 저장하면서 스케줄 체험 예약도 같이 (team.js saveLead → tlead book)
js = sub1("</select></label></div><label>상담 내용<textarea required name=body", "</select></label></div><label>체험 예약 날짜 (체험 PT 예정일 때)<input type=date name=trialDate max=\"'+add(D,365)+'\"></label><label>체험 예약 시간 (선택)<input type=time name=time step=600></label><label>상담 내용<textarea required name=body", js)
# [12-22 진우님] 회원 탭 처음 값 = 진행 중. null = 직접 고르지 않은 처음 상태 → 평소엔 진행 중, 검색하거나 선수 시합 필터를 쓰는 동안은 전체(종료·미등록 회원도 이름으로 찾게). 직접 누른 탭은 검색 중에도 그대로 (PC listTypeNow 와 같은 규칙)
js = sub1("let passRosterFilter='';", "let passRosterFilter=null,rosterNow=()=>passRosterFilter===null?(KO.norm(q)||TEAM.cpF?'':'active'):passRosterFilter;", js)
js = sub1("function go(n){passRosterFilter='';", "function go(n){passRosterFilter=null;", js)
js = sub1("function setRosterCoach(value){passRosterFilter='';", "function setRosterCoach(value){passRosterFilter=null;", js)
js = sub1("function setConsult(n){passRosterFilter='';", "function setConsult(n){passRosterFilter=null;", js)
js = sub1("const visible=passRosterFilter?searched.filter(i=>memberPassState(i)===passRosterFilter):searched;", "const rf=rosterNow(),visible=rf?searched.filter(i=>memberPassState(i)===rf):searched;", js)
js = sub1("const current=fromHome?'':passRosterFilter;", "const current=fromHome?'':rosterNow();", js)
js = sub1(" passRosterFilter=key;", " passRosterFilter=key==='active'&&!KO.norm(q)?null:key;", js)
# [12-22 진우님] 예정 수강권만 있는 회원도 '진행 중' (인원수·목록 모두, PC listFilterOk 와 같은 기준)
js = sub1("return passOn(i)?'active':'scheduled';", "return 'active';", js)
# [12-22 진우님] 선수 시합: 시합 탭 내용·목록 배지·선수 시합 필터(이름·대회명·장소 검색)·홈 '7일 내 시합 예정' (team.js compUi)
js = sub1("+[cond,logs,pain,exams,jobs][t]()", "+[cond,logs,pain,exams,jobs,compTab][t]()", js)
js = sub1("<span class=kind>'+esc(p.kind)+'</span>'+", "<span class=kind>'+esc(p.kind)+'</span>'+TEAM.cpBadge(i)+", js)
js = sub1("<span class=grow>'+esc(names[i])+'<small>'+(page===2?", "<span class=grow>'+esc(names[i])+TEAM.cpBadge(i)+'<small>'+(page===2?", js)
js = sub1("function go(n){passRosterFilter=null;", "function go(n){passRosterFilter=null;TEAM.cpF='';", js)
js = sub1("const base=page===2?staffIds():allIds().filter(i=>!admin||ownerFilter<0||ownerFilter===own(i));", "const all0=page===2?staffIds():allIds().filter(i=>!admin||ownerFilter<0||ownerFilter===own(i)),base=page===1?TEAM.cpBase(all0):all0;", js)
js = sub1("base.filter(i=>KO.hit(q,names[i],[people[i].number]))", "base.filter(i=>KO.hit(q,names[i],[people[i].number])||page===1&&TEAM.cpHit(i,q))", js)
js = sub1("passMemberTabs(searched,false)+'</div>'", "passMemberTabs(searched,false)+'</div>'+TEAM.cpSel()", js)
js = sub1("list(KO.order(orderedMembers(visible),", "list(KO.order(TEAM.cpSort(orderedMembers(visible)),", js)
js = sub1('placeholder="회원 이름 검색"></label>', 'placeholder="\'+(page===1&&!consulting&&TEAM.cpF?\'이름 · 대회명 · 장소 검색\':\'회원 이름 검색\')+\'"></label>', js)
js = sub1("todo.length+'명'+I(6)+'</button></div>'+passNotices()", "todo.length+'명'+I(6)+'</button>'+TEAM.cpHome(ids)+'</div>'+passNotices()", js)
if '</script' in js:
    raise SystemExit('스크립트 안에 </script 가 있어요')

# [12-22 진우님] 홈 화면·즐겨찾기 이름 = 한글 '바디오프팀' (PC 와 같게)
title = '바디오프팀' + (' · 테스트' if env == 'test' else '')
head = head.replace('BODY OFF TEAM · 강사용 시안', 'BODY OFF TEAM · 강사용').replace('회원 수강권, 수업일지, 스케줄과 정산을 샘플 데이터로 체험해 보세요.', '바디오프짐 강사용 앱')
head = re.sub(r'<title>.*?</title>', f'<title>{title}</title>', head, count=1, flags=re.S) if '<title>' in head else head
ICON_LINKS = '<link rel="icon" type="image/png" sizes="32x32" href="favicon-32.png"><link rel="apple-touch-icon" href="apple-touch-icon.png"><link rel="manifest" href="manifest.webmanifest"><meta name="apple-mobile-web-app-title" content="바디오프팀"><meta name="apple-mobile-web-app-capable" content="yes">'
head = head.replace('<title>', ICON_LINKS + '<title>', 1)
# [12-18] 상단 상태바 색 = 앱 맨 위 배경색 (theme-color·홈 화면 앱). 팝업·전체 화면일 때는 team.js 가 바꿔요
head = sub1('<meta name=theme-color content="#ffffff">', '<meta name=theme-color content="#fcf9ef">', head)
page = (head + '<script type="text/plain" id="v37src">' + js + '</script>'
        + '<script src="config.js"></script><script src="exlib.js"></script><script src="team.js"></script>' + tail)

out_dir.mkdir(parents=True, exist_ok=True)
(out_dir / 'index.html').write_text(page, encoding='utf-8')
import json, shutil
for f in ['icon-192.png', 'icon-512.png', 'maskable-512.png', 'apple-touch-icon.png', 'favicon-32.png']:   # 홈 화면 아이콘 = 바디오프짐 B 로고
    shutil.copyfile(HERE.parent / 'icons' / f, out_dir / f)
(out_dir / 'manifest.webmanifest').write_text(json.dumps({'name': '바디오프팀', 'short_name': '바디오프팀', 'lang': 'ko', 'id': './', 'start_url': './', 'scope': './', 'display': 'standalone', 'background_color': '#000000', 'theme_color': '#fcf9ef',
    'icons': [{'src': 'icon-192.png', 'sizes': '192x192', 'type': 'image/png', 'purpose': 'any'}, {'src': 'icon-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'any'}, {'src': 'maskable-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'maskable'}]}, ensure_ascii=False, indent=1), encoding='utf-8')
(out_dir / 'team.js').write_text((HERE / 'team.js').read_text(encoding='utf-8'), encoding='utf-8')
# 운동 라이브러리 기본 운동 (PC 코치 대시보드 BASE_EX·BASE_DOSE 그대로) → 과제 작성 때 검색·선택하면 이름·하는 방법·느낌·중단 기준·권장 횟수를 불러와요
pc_src = (HERE.parent.parent / 'index.html').read_text(encoding='utf-8')
QS = r"'((?:[^'\\]|\\.)*)'"
unq = lambda t: t.replace("\\'", "'").replace('\\\\', '\\')
m0 = pc_src.index('const BASE_EX = ['); m1 = pc_src.index('\n].map(', m0)
d0 = pc_src.index('const BASE_DOSE = {'); d1 = pc_src.index('\n};', d0)
dose = {}
for ln in pc_src[d0:d1].split('\n'):
    mm = re.match(r"\s*" + QS + r":\s*\[(\d+),\s*" + QS, ln)
    if mm: dose[unq(mm.group(1))] = [int(mm.group(2)), unq(mm.group(3))]
def kv_map(start, one_line=False):
    i0 = pc_src.index(start); i1 = pc_src.index('\n', i0) if one_line else pc_src.index('\n}', i0)
    return {unq(k): unq(v) for k, v in re.findall(QS + r":\s*" + QS, pc_src[i0:i1])}
en = kv_map('const BASE_EN = {')
part_of = kv_map('const PART_OF = {', True)
kind_of = {}
for mm in re.finditer(r"\[([^\]]*)\]\.forEach\(n => KIND_OF\[n\] = " + QS + r"\)", pc_src):
    for n in re.findall(QS, mm.group(1)): kind_of[unq(n)] = unq(mm.group(2))
if len(en) < 50 or len(part_of) < 10 or len(kind_of) < 20: raise SystemExit('운동사전 분류를 읽지 못했어요')
lib, seen = [], set()
for ln in pc_src[m0:m1].split('\n'):
    if not re.match(r"\s*\['", ln): continue
    q = [unq(x) for x in re.findall(QS, ln)]
    if len(q) < 6 or (q[0], q[2]) in seen: continue
    seen.add((q[0], q[2]))
    e = {'muscle': q[0], 'where': q[1], 'name': q[2], 'how': q[3], 'feel': q[4], 'stop': q[5]}
    if q[2] in dose: e['dsets'], e['dose'] = dose[q[2]]
    # [12-21] 운동사전 개편: 영문명·부위·유형·난이도(예전 '기초' 표시만 기초, 나머지 미지정)도 PC 와 같은 값으로
    if q[2] in en: e['en'] = en[q[2]]
    e['part'] = part_of.get(q[0], '기타'); e['kind'] = kind_of.get(q[2], '근력·안정화')
    if re.search(r",\s*true\]\s*,?\s*$", ln): e['lv'] = '기초'
    lib.append(e)
if len(lib) < 50: raise SystemExit('운동 라이브러리를 읽지 못했어요 (' + str(len(lib)) + ')')
import json
(out_dir / 'exlib.js').write_text('/* 운동 라이브러리 기본 운동 (PC BASE_EX·BASE_DOSE, 빌드할 때 만들어요). 센터에서 직접 추가한 운동·영상은 서버 데이터에서 합쳐요 */\nwindow.TEAM_EXLIB = ' + json.dumps(lib, ensure_ascii=False) + ';\nwindow.TEAM_EXPART = ' + json.dumps(part_of, ensure_ascii=False) + ';\n', encoding='utf-8')
(out_dir / 'config.js').write_text(
    '/* 서버 주소 (빌드할 때 정해져요) */\n'
    f"window.TEAM_API = '{api}';\nwindow.TEAM_ENV = '{env}';\n", encoding='utf-8')
print(f'public/m 준비 완료 ({env})')
