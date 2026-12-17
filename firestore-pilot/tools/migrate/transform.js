'use strict';
// 가져오기 전 정리 (순수 함수 — 검사에서도 같은 함수를 써요)
//  · 가상·테스트 회원 빼기: exclude = 회원 ID 목록 (그 회원의 모든 기록·로그인·알림 등록도 함께)
//  · 체험PT 회원 → 대표의 상담 회원: 회원 문서는 그대로 두고(측정·메모·기록 연결 유지) heldAsLead 표시 + leads 에 상담 회원 1건(fromClient)
//    정식 전환하면 같은 회원 ID 로 되살아나서 예전 기록이 그대로 이어져요 (TeamApp leadConvert_)
const { memberOf } = require('./lib');

function transform(cols, opt) {
  const ex = new Set(opt.exclude || []), out = {}, report = { excluded: {}, trial: 0, trialIds: [] };
  Object.keys(cols).forEach(col => {
    out[col] = cols[col].filter(r => {
      const m = memberOf(col, r.id, r.o) || (col === 'clients' ? r.id : '');
      if (ex.has(m) || (col === 'clients' && ex.has(r.id))) { report.excluded[col] = (report.excluded[col] || 0) + 1; return false; }
      return true;
    }).map(r => ({ id: r.id, o: Object.assign({}, r.o), updatedAt: r.updatedAt }));
  });
  if (opt.trialSlot) {
    const today = opt.today, leads = out.leads = out.leads || [];
    (out.clients || []).forEach(c => {
      if ((c.o.owner || 'admin') !== opt.trialSlot) return;
      const lid = 'LT' + c.id;
      const note = String(c.o.note || '').trim();
      leads.push({ id: lid, o: { name: String(c.o.name || '').slice(0, 30) || '(이름 없음)', owner: 'admin', kind: c.o.type === '선수' ? '선수' : '웰니스러버',
        history: [{ date: /^\d{4}-\d{2}-\d{2}$/.test(String(c.o.createdAt || '')) ? c.o.createdAt : today, stage: '체험 PT 완료', body: '기존 체험PT 회원 이관' + (note ? ' · ' + note.slice(0, 500) : ''), by: 'admin', gen: 1 }],
        createdAt: c.o.createdAt || today, fromClient: c.id, migratedFrom: opt.trialSlot }, updatedAt: '' });
      c.o.owner = 'admin'; c.o.heldAsLead = lid; c.o.trialFrom = opt.trialSlot;
      report.trial++; report.trialIds.push(c.id);
    });
  }
  return { cols: out, report };
}
module.exports = { transform };
