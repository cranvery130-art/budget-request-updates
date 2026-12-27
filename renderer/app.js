// © 2026 양쌤스튜디오 (https://yangssaem.com/) · 만든 곳 표시를 지우지 말아 주세요.
/* 예산 요구서 작성 프로그램 화면 */
(function () {
  'use strict';
  const C = window.Core;
  const { toNum, won, posInt } = C;
  const api = window.api || {
    // 브라우저로 열었을 때(시험용): 작업은 브라우저 안에만 저장
    loadDraft: async () => localStorage.getItem('budget-draft'),
    saveDraft: async (t) => { localStorage.setItem('budget-draft', t); return true; },
    saveXlsx: async ({ name, base64 }) => {
      const a = document.createElement('a'); a.href = 'data:application/octet-stream;base64,' + base64; a.download = name; a.click(); return name;
    },
    showSaved: async () => false, openDraftFolder: async () => false, version: async () => '',
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const when = (t) => { const d = new Date(t); if (isNaN(d)) return ''; const p2 = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const $ = (sel, el) => (el || document).querySelector(sel);
  const PEOPLE_UNITS = ['명', '개', '대', '권', '부', '종', '식', '팀', '반', '학급'];
  const TIMES_UNITS = ['회', '개', '월', '일', '시간', '식', '종', '권', '대', '부', '명', '차시', '박'];
  let uid = Date.now();
  const newId = () => 'r' + (uid++).toString(36);

  function schoolYear() { const d = new Date(); return d.getMonth() + 1 >= 3 ? d.getFullYear() : d.getFullYear() - 1; }
  function blankState() {
    const y = schoolYear();
    return {
      v: 1, mode: 'chu',
      chu: { meta: { title: `${y}학년도 학교회계  추가경정예산 요구서`, person: '', reason: '', dept: '' }, rows: [], source: null, view: 'nz' },
      bon: { meta: { title: `${y + 1}학년도 학교회계 본예산 편성 요구서`, owner: '', deadline: '', extra: '** 정책사업-단위사업 은 생략가능' }, rows: [], source: null, withZero: false },
      sung: { meta: { title: `${y}학년도 학교회계 성립전예산 편성 요구서`, fund: '목적사업비전입금', biz: '', amount: '', docNo: '', docDate: '', person: '', due: '', owner: '' }, checks: {}, rows: [], source: null, picks: null },
    };
  }
  let S = blankState();
  const MODE_NAME = { chu: '추가경정예산 요구서', bon: '본예산 편성 요구서', sung: '성립전예산 편성 요구서' };

  // ------------------------------------------------------------ 저장
  let saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => api.saveDraft(JSON.stringify(S)).then(() => { const el = $('#saved'); if (el) el.textContent = '자동 저장 ' + when(Date.now()).split(' ').pop(); }).catch((e) => toast('작업 저장 실패: ' + e.message, true)), 500);
  }
  function toast(msg, err) {
    const t = $('#toast'); t.textContent = msg; t.className = 'show' + (err ? ' err' : '');
    clearTimeout(toast.t); toast.t = setTimeout(() => { t.className = ''; }, err ? 6000 : 3200);
  }

  // ------------------------------------------------------------ 파일 읽기
  async function readRows(file) {
    if (file.size > 30 * 1048576) throw new Error('파일이 너무 커요(30MB까지).');
    const buf = new Uint8Array(await file.arrayBuffer());
    if (buf[0] === 0xD0 && buf[1] === 0xCF) return window.XlsRead.readXls(buf).rows;
    if (buf[0] === 0x50 && buf[1] === 0x4B) {
      const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf.buffer);
      const resume = C.readResume(wb);
      if (resume) return { resume };
      const ws = wb.worksheets[0]; const rows = [];
      ws.eachRow({ includeEmpty: true }, (row, r) => {
        const a = []; row.eachCell({ includeEmpty: true }, (cell, c) => {
          let v = cell.value; if (v && typeof v === 'object') v = v.result != null ? v.result : (v.richText ? v.richText.map((x) => x.text).join('') : v.text != null ? v.text : '');
          a[c - 1] = v;
        });
        rows[r - 1] = a;
      });
      for (let i = 0; i < rows.length; i++) rows[i] = rows[i] || [];
      return rows;
    }
    // 일부 시스템은 표(HTML)를 .xls 이름으로 내려줘요
    let text = new TextDecoder('utf-8').decode(buf);
    if (text.includes('�')) { try { text = new TextDecoder('euc-kr').decode(buf); } catch (e) { /* 그대로 */ } }
    if (/<table/i.test(text)) {
      const doc = new DOMParser().parseFromString(text, 'text/html');
      const t = doc.querySelector('table'); const rows = [];
      t.querySelectorAll('tr').forEach((tr) => rows.push([...tr.children].map((td) => {
        const s = td.textContent.replace(/ /g, ' '); const n = s.replace(/[,\s]/g, '');
        return /^-?\d+(\.\d+)?$/.test(n) ? Number(n) : s;
      })));
      return rows;
    }
    throw new Error('엑셀 파일(.xls, .xlsx)이 아니에요.');
  }

  async function loadCard(file) {
    let mode = S.mode; let D = S[mode];
    let items, got;
    try { got = await readRows(file); } catch (e) { toast(e.message, true); return; }
    if (got && got.resume) return resumeFrom(file, got.resume);
    if (mode === 'sung') return loadSungCard(file, got);
    try { items = C.parseCard(got); } catch (e) {
      toast(/예산현액/.test(e.message) ? e.message + ' (이 프로그램으로 내보낸 요구서라면 이어서 할 정보가 없는 옛 파일이에요.)' : e.message, true); return;
    }
    if (D.rows.length && !confirm(`지금 작성 중인 ${mode === 'chu' ? '추경' : '본예산'} 요구서를 새 카드 내용으로 바꿀까요?\n(지금 내용은 지워져요. 먼저 엑셀로 내보내 두면 안전해요.)`)) return;
    if (mode === 'chu') {
      D.rows = items.map((it) => ({
        id: newId(), include: it.committed !== it.budget, sub: it.sub, item: it.item, cost: it.cost, name: it.name,
        A: it.committed, B: it.budget, committed: it.committed, plus: '', price: '', people: '', peopleUnit: '명', times: '', timesUnit: '회', basis: '', basisAuto: true, note: '',
      }));
      D.view = 'nz';
    } else {
      D.rows = items.filter((it) => D.withZero || it.budget || it.committed).map((it) => bonRowFrom(it));
      if (D.last) applyLast(D, true);
    }
    D.source = { name: file.name, at: Date.now(), fileTime: file.lastModified || null, count: items.length };
    save(); render();
    toast(`${file.name}에서 ${items.length}개 항목을 읽었어요.`);
  }
  // 성립전: 카드는 세부사업·세부항목·비목 이름을 고를 때만 써요(표 줄은 바꾸지 않아요)
  function loadSungCard(file, got) {
    let items; try { items = C.parseCard(got); } catch (e) { toast(e.message, true); return; }
    const uniq = (f) => [...new Set(items.map(f).map((x) => String(x || '').trim()).filter(Boolean))].slice(0, 500);
    S.sung.picks = { sub: uniq((it) => it.sub), item: uniq((it) => it.item), cost: uniq((it) => it.cost) };
    S.sung.source = { name: file.name, at: Date.now(), fileTime: file.lastModified || null, count: items.length };
    save(); render();
    toast(`${file.name}에서 세부사업 ${S.sung.picks.sub.length}개 이름을 읽었어요. 표의 이름 칸을 누르면 골라 쓸 수 있어요.`);
  }
  function resumeFrom(file, { mode, data }) {
    const name = MODE_NAME[mode];
    const cur = S[mode];
    if (cur.rows.length && !confirm(`'${file.name}'은 이 프로그램으로 내보낸 ${name}예요.\n지금 화면의 ${name} 작업을 이 파일 내용으로 바꿔 이어서 할까요?`)) return;
    const b = blankState()[mode];
    S[mode] = { ...b, ...data, meta: { ...b.meta, ...(data.meta || {}) }, rows: data.rows.map((r) => ({ ...r, id: newId() })) };
    S[mode].source = { ...(data.source || {}), name: (data.source && data.source.name) || '', resumed: file.name, savedAt: data.savedAt || null, at: Date.now(), count: data.rows.length };
    S.mode = mode; save(); render();
    toast(`${file.name}에서 ${name} 작업을 이어서 열었어요${data.savedAt ? ` (마지막 저장 ${when(data.savedAt)})` : ''}.`);
  }
  function bonRowFrom(it) {
    return { id: newId(), policy: '', unit: '', sub: it.sub || '', item: it.item || '', cost: it.cost || '', name: it.name || '',
      target: it.budget || 0, amount: it.budget || 0, price: '', people: '', peopleUnit: '명', times: '', timesUnit: '회', formula: '', formulaAuto: true,
      owner: S.bon.meta.owner || '', ref: it.budget != null ? { budget: it.budget, committed: it.committed } : null };
  }

  // ------------------------------------------------------------ 작년도 파일(본예산, 선택)
  async function loadLast(file) {
    const D = S.bon; let got, res;
    try { got = await readRows(file); res = C.readLastYear(got); } catch (e) { toast(e.message, true); return; }
    D.last = { name: file.name, kind: res.kind, at: Date.now(), fileTime: file.lastModified || null, items: res.items };
    const n = applyLast(D, true); save(); render();
    toast(`작년도 ${res.kind === 'req' ? '본예산 요구서' : '사업관리카드'} ${file.name}에서 ${res.items.length}개 항목을 읽었어요.` + (D.rows.length ? ` 같은 항목 ${n.same}개, 새 항목 ${n.fresh}개, 작년에만 ${n.gone}개예요.` : ' 올해 사업관리카드를 넣으면 비교해요.'));
  }
  // 올해 줄과 작년 항목을 맞춰 표시하고, prefill이면 작년 요구서의 정책·단위사업·인원·횟수를 빈 칸에 채워요.
  function applyLast(D, prefill) {
    const L = D.last; const cur = D.rows.filter((r) => !r.revived);
    D.rows.forEach((r) => { if (!r.revived) { delete r.isNew; delete r.lastRef; } });
    D.gone = [];
    if (!L) return { same: 0, fresh: 0, gone: 0 };
    if (!D.rows.length) return { same: 0, fresh: 0, gone: L.items.length };
    const revivedKeys = new Set(D.rows.filter((r) => r.revived).map((r) => r.revived));
    const { match, gone } = C.compareYears(cur, L.items);
    cur.forEach((r, i) => {
      const j = match[i];
      if (j < 0) { r.isNew = true; return; }
      const l = L.items[j];
      r.lastRef = { amount: l.amount, kind: L.kind, formula: l.formula || '' };
      if (!prefill || L.kind !== 'req') return;
      if (!r.policy && l.policy) r.policy = l.policy;
      if (!r.unit && l.unit) r.unit = l.unit;
      if (toNum(r.price) || r.people || r.times) return;
      if (l.people || l.times) {
        r.people = l.people || ''; r.peopleUnit = l.peopleUnit || '명'; r.times = l.times || ''; r.timesUnit = l.timesUnit || '회'; if (l.extra && l.extra.length) r.extra = l.extra.map((x) => ({ ...x }));
        bonApply(r, 'people', r.people);
      } else if (l.formula && Math.round(toNum(l.amount)) === Math.round(toNum(r.amount)) && !r.formula) { r.formula = l.formula; r.formulaAuto = false; }
    });
    D.gone = gone.filter((j) => !revivedKeys.has(String(j))).map((j) => j);
    return { same: match.filter((j) => j >= 0).length, fresh: cur.filter((r) => r.isNew).length, gone: D.gone.length };
  }
  function revive(D, j) {
    const l = D.last && D.last.items[j]; if (!l) return;
    const r = bonRowFrom({ sub: l.sub, item: l.item, cost: l.cost, name: l.name, budget: null });
    r.ref = null; r.policy = l.policy || ''; r.unit = l.unit || ''; r.target = l.amount || 0; r.amount = l.amount || 0;
    r.revived = String(j); r.lastRef = { amount: l.amount, kind: D.last.kind, formula: l.formula || '' };
    if (l.price) { Object.assign(r, { price: l.price, people: l.people || '', peopleUnit: l.peopleUnit || '명', times: l.times || '', timesUnit: l.timesUnit || '회', extra: (l.extra || []).map((x) => ({ ...x })) }); bonApply(r, 'price', r.price); }
    else if (l.formula) { r.formula = l.formula; r.formulaAuto = false; }
    let at = -1; D.rows.forEach((x, i) => { if (C.txt(x.sub) === C.txt(l.sub)) at = i; });
    D.rows.splice(at >= 0 ? at + 1 : D.rows.length, 0, r);
    D.gone = D.gone.filter((x) => x !== j);
    return r;
  }
  let lastNoteOpen = false;
  const LAST_NOTE = `<ul>
      <li><b>넣을 수 있는 파일은 두 가지예요.</b> 둘 중 하나만 넣어요.
        <ol><li><b>작년에 낸 본예산 요구서(엑셀)</b>: 같은 항목에 작년 요구금액을 보여 주고, 빈 칸에 작년 정책·단위사업과 인원·횟수를 채워요. 이 프로그램으로 내보낸 파일이 가장 정확하고, 학교 서식으로 쓴 요구서도 읽어요.</li>
        <li><b>작년 사업관리카드(예산)</b>: 작년 예산현액만 비교용으로 보여 줘요. 산출식은 카드에 없어서 채우지 않아요.</li></ol></li>
      <li><b>요구금액 시작값은 그대로 올해 예산현액</b>이에요. 작년 인원·횟수를 넣으면 단가만 다시 계산돼요.</li>
      <li>세부사업·세부항목·비목·산출내역이 모두 같으면 같은 항목으로 봐요. 산출내역 글자만 바뀌어 하나씩 남은 것도 같은 항목으로 맞춰요.</li>
      <li><span class="tag new">새 항목</span> 올해 카드에만 있는 항목이에요. <span class="tag gone">작년에만</span> 작년에만 있던 항목은 표 아래에 모이고 내보내기에 들어가지 않아요. 필요하면 [다시 넣기]를 눌러요.</li>
      <li>작년 파일은 읽기만 하고 바꾸지 않아요. 비교는 이 PC 안에서만 해요.</li>
    </ul>`;
  function lastBarHtml(D) {
    const L = D.last;
    const btn = `<button class="notebtn ${lastNoteOpen ? 'on' : ''}" data-act="toggleNote" aria-expanded="${lastNoteOpen}">참고사항 <span>${lastNoteOpen ? '접기 ▴' : '펼치기 ▾'}</span></button>`;
    const note = `<div class="lastnote" ${lastNoteOpen ? '' : 'hidden'}>${LAST_NOTE}</div>`;
    if (!L) {
      return `<div class="lastbar" data-drop-last><div class="lastrow"><span class="lt">작년도 파일</span><span class="opt-tag">선택</span>${btn}
        <span class="muted">작년 본예산 요구서 또는 작년 사업관리카드를 넣으면 작년 금액과 비교하고 새 항목·사라진 항목을 표시해요.</span>
        <span class="sp"></span><button class="btn sm" data-act="pickLast">작년도 파일 넣기</button></div>${note}</div>`;
    }
    const fresh = D.rows.filter((r) => r.isNew).length; const gone = (D.gone || []).length;
    const same = D.rows.filter((r) => r.lastRef && !r.revived).length;
    return `<div class="lastbar on" data-drop-last><div class="lastrow"><span class="lt">작년도 파일</span><span class="opt-tag">선택</span>${btn}
      <b>${esc(L.name)}</b><span class="muted">(${L.kind === 'req' ? '작년 본예산 요구서' : '작년 사업관리카드'} · ${L.items.length}개 항목${L.fileTime ? ` · 파일 날짜 ${esc(when(L.fileTime))}` : ''})</span>
      ${D.rows.length ? `<span>같은 항목 ${same}</span><span class="tag new">새 항목 ${fresh}</span><span class="tag gone">작년에만 ${gone}</span>` : '<span class="muted">올해 사업관리카드를 넣으면 비교해요.</span>'}
      <span class="sp"></span><button class="btn sm" data-act="pickLast">다른 작년도 파일</button><button class="btn sm" data-act="clearLast">작년도 파일 빼기</button></div>${note}</div>`;
  }
  function goneHtml(D) {
    const g = D.gone || []; if (!D.last || !g.length || !D.rows.length) return '';
    const lab = D.last.kind === 'req' ? '작년 요구금액' : '작년 예산현액';
    return `<div class="gonebox"><h3>작년에만 있던 항목 <span class="tag gone">${g.length}개</span> <span class="muted">올해 카드에 없어요. 내보내기에 들어가지 않아요.</span></h3>
      <table class="form gone"><thead><tr><th>세부사업명</th><th>세부항목명</th><th>원가통계비목명</th><th>산출내역</th><th>작년 산출식</th><th>${lab}</th><th></th></tr></thead><tbody>
      ${g.map((j) => { const l = D.last.items[j]; return `<tr data-gone="${j}"><td>${esc(l.sub)}</td><td>${esc(l.item)}</td><td>${esc(l.cost)}</td><td>${esc(l.name)}</td><td>${esc(l.formula || '')}</td><td class="num">${won(l.amount)}</td><td class="c"><button class="btn sm" data-act="revive">다시 넣기</button></td></tr>`; }).join('')}
      </tbody></table></div>`;
  }

  // ------------------------------------------------------------ 공통 화면 조각
  function dropHtml(D, mode) {
    if (D.source) {
      const src = D.source;
      const info = src.resumed
        ? `이어서 연 파일: <b>${esc(src.resumed)}</b> · <span class="stamp">이 파일 마지막 저장 ${esc(when(src.savedAt) || '알 수 없음')}</span> · ${src.count}줄`
        : `불러온 카드: <b>${esc(src.name)}</b> · ${src.fileTime ? `<span class="stamp">카드 파일 날짜 ${esc(when(src.fileTime))}</span> · ` : ''}${src.count}개 항목 · 불러온 때 ${esc(typeof src.at === 'number' ? when(src.at) : src.at)}`;
      const ex = src.lastExport ? ` · <span class="stamp">마지막 내보내기 ${esc(when(src.lastExport.at))} (${esc(src.lastExport.name)})</span>` : '';
      return `<div class="loaded" data-drop>${info}${ex}
        <span class="sp"></span><span class="muted">새 카드를 여기에 끌어다 놓아도 돼요</span>
        <button class="btn sm" data-act="pick">다른 카드 불러오기</button></div>`;
    }
    return `<div class="drop" data-drop>
      <h3>사업관리카드(예산) 엑셀 파일을 여기에 끌어다 놓으세요</h3>
      <p>K-에듀파인에서 내려받은 .xls 또는 .xlsx 파일이에요. 원본 파일은 읽기만 하고 바꾸지 않아요.</p>
      <p><b>이어서 하기</b>: 이 프로그램으로 내보낸 요구서 엑셀을 넣으면 하던 작업이 그대로 다시 열려요.</p>
      <button class="btn primary" data-act="pick">파일 고르기</button>
      ${mode === 'bon' ? `<br><label class="opt"><input type="checkbox" data-k="withZero" ${D.withZero ? 'checked' : ''}> 올해 예산이 0원인 항목도 넣기</label>` : ''}
    </div>`;
  }
  const unitSel = (list, v, k) => `<select data-k="${k}">${list.map((u) => `<option ${u === v ? 'selected' : ''}>${u}</option>`).join('')}</select>`;
  // 추경 산출기초: 본예산처럼 칸마다 '고정' 체크가 있어요
  const chuCalcHtml = (r) => `<div class="calc">
      ${fixBox(r, 'price')}<input class="${fixed(r, 'price').trim()}" data-k="price" placeholder="단가" value="${esc(r.price ? won(r.price) : '')}" inputmode="numeric"><span>원×</span>
      ${fixBox(r, 'people')}<input class="s${fixed(r, 'people')}" data-k="people" placeholder="인원" value="${esc(r.people || '')}" inputmode="numeric">${unitSel(PEOPLE_UNITS, r.peopleUnit, 'peopleUnit')}<span>×</span>
      ${fixBox(r, 'times')}<input class="s${fixed(r, 'times')}" data-k="times" placeholder="횟수" value="${esc(r.times || '')}" inputmode="numeric">${unitSel(TIMES_UNITS, r.timesUnit, 'timesUnit')}
    </div>`;
  // 증감 칸 글자: +5,000 / -5,000
  const signWon = (n) => { const v = Math.round(toNum(n)); return v > 0 ? '+' + won(v) : v < 0 ? '-' + won(-v) : ''; };
  // +·-·△ 부호를 읽어요(△는 감액)
  const signNum = (v) => { const t = String(v == null ? '' : v).replace(/[△▽]/g, '-').replace(/[^\d+\-]/g, ''); const neg = /^[^\d]*-/.test(t); const n = Number(t.replace(/[^\d]/g, '')) || 0; return neg ? -n : n; };

  // 사업·항목이 바뀌는 곳에 굵은 줄을 긋고, 세부항목명이 바뀔 때마다 바탕색을 번갈아 칠해요
  let band = 0;
  function grpClass(r, prev) {
    const newSub = !prev || prev.sub !== r.sub;
    const newItem = newSub || prev.item !== r.item;
    if (!prev) band = 0; else if (newItem) band++;
    return [newSub && prev ? 'g-sub' : '', !newSub && newItem ? 'g-item' : '', band % 2 ? 'band' : ''].join(' ');
  }

  // ------------------------------------------------------------ 추경 모드
  function chuVisible(r, view) {
    if (view === 'on') return r.include;
    if (view === 'diff') return Math.round(toNum(r.A)) !== Math.round(toNum(r.B));
    if (view === 'nz') return r.include || toNum(r.B) || toNum(r.committed) || toNum(r.A);
    return true;
  }
  function chuTotals(D) {
    let A = 0, B = 0, n = 0;
    for (const r of D.rows) if (r.include) { A += Math.round(toNum(r.A)); B += Math.round(toNum(r.B)); n++; }
    return { A, B, n };
  }
  function deltaHtml(d) { return d > 0 ? `<span class="up">+${won(d)}</span>` : d < 0 ? `<span class="down">△${won(-d)}</span>` : '0'; }

  function chuRowHtml(r, prev) {
    const sameSub = prev && prev.sub === r.sub, sameItem = sameSub && prev.item === r.item;
    const auto = r.basisAuto !== false && toNum(r.price);
    const d = Math.round(toNum(r.A)) - Math.round(toNum(r.B));
    return `<tr data-id="${r.id}" class="${r.include ? '' : 'off'} ${grpClass(r, prev)}">
      <td class="c"><input type="checkbox" data-k="include" ${r.include ? 'checked' : ''} title="체크한 줄만 내보내요"></td>
      <td class="grp ${sameSub ? 'cont' : ''}">${esc(r.sub)}</td>
      <td class="grp ${sameItem ? 'cont' : ''}">${esc(r.item)}</td>
      <td>${esc(r.name)}<span class="hint">${esc(r.cost)}</span></td>
      <td class="num"><div class="amtrow">${fixBox(r, 'amount')}<input class="amt${fixed(r, 'amount')}" data-k="A" value="${won(r.A)}" inputmode="numeric"></div>
        <span class="adj" data-out="adj">${esc(r.adjNote || '')}</span>
        <span class="hint">원인행위 ${won(r.committed)} · <button class="btn link" data-act="useCommitted">집행액</button> <button class="btn link" data-act="useBase">기정액</button></span></td>
      <td class="num">${won(r.B)}</td>
      <td class="num"><span data-out="delta">${deltaHtml(d)}</span>
        <label class="plus" title="기정예산액에서 늘릴 금액은 +, 줄일 금액은 -를 앞에 붙여 적어요">증감 <input data-k="plus" value="${esc(signWon(r.plus))}" placeholder="+0 / -0" inputmode="numeric"></label></td>
      <td>${chuCalcHtml(r)}
        <div class="btxt"><input data-k="basis" list="basisList" value="${esc(C.chuBasis(r))}" placeholder="예: 사업취소, 집행잔액 감액"><span class="auto" data-out="auto">${auto ? '자동' : ''}</span></div></td>
      <td><input class="t" data-k="note" value="${esc(r.note)}"></td>
    </tr>`;
  }

  function renderChu() {
    const D = S.chu; const m = D.meta;
    const vis = D.rows.filter((r) => chuVisible(r, D.view));
    const t = chuTotals(D);
    return `
    <div class="page-head"><div><h2>추가경정예산 요구서</h2><p>원인행위금액 → 추경요구액(A), 예산현액 → 기정예산액(B)으로 들어가요. 체크한 줄만 내보내요.</p></div>
      <div class="head-act"><button class="btn" data-act="reset" ${D.rows.length ? '' : 'disabled'}>새로 시작</button><button class="btn" data-act="pick">사업관리카드 불러오기</button><button class="btn primary" data-act="export" ${D.rows.length ? '' : 'disabled'}>엑셀로 내보내기</button></div></div>
    <details class="how" ${D.rows.length ? '' : 'open'}><summary>사용법</summary><ol>
      <li>사업관리카드(예산) 엑셀을 끌어다 놓거나 [파일 고르기]로 넣어요. 두 금액이 다른 줄(집행 후 남거나 모자란 줄)이 처음부터 체크돼요.</li>
      <li><b>감액</b>: 그대로 두면 추경요구액이 원인행위금액(집행한 만큼)이라 남은 금액이 감액돼요. 다른 금액으로 바꾸려면 추경요구액 칸에 바로 적어요.</li>
      <li><b>증감</b>: [증감] 칸에 <b>+</b>나 <b>-</b>를 먼저 쓰고 금액을 적어요. +50,000이면 늘리고, -50,000이면 줄여서 추경요구액 = 기정예산액 ± 금액이 돼요.</li>
      <li><b>산출기초</b>: 단가·인원·횟수를 적으면 추경요구액이 저절로 계산되고 "25,000원×2명×3회=150,000원"처럼 써져요. 칸 옆 <b>고정</b>을 체크한 칸은 그대로 두고, 체크 안 한 칸이 맞춰 계산돼요(본예산과 같아요). 이유만 쓰려면 아래 글칸에 "사업취소"처럼 적어요.</li>
      <li>위의 부서·담당자·변경사유를 채우고 [엑셀로 내보내기]를 눌러요. 추경예산요구서 서식 모양 그대로 새 파일이 만들어져요.</li>
      <li>중간에 멈춰도 돼요. 내보낸 엑셀을 나중에 다시 넣으면 하던 작업이 이어서 열려요. 자세한 건 위쪽 [가이드]를 눌러 봐요.</li>
    </ol></details>
    ${dropHtml(D, 'chu')}
    ${D.rows.length ? `
    <div class="meta">
      <label class="w2">제목<input data-m="title" value="${esc(m.title)}"></label>
      <label>부서명<input data-m="dept" value="${esc(m.dept)}" placeholder="예: 인성안전부"></label>
      <label>부서 및 담당자<input data-m="person" value="${esc(m.person)}" placeholder="예: 인성안전부 홍길동"></label>
      <label class="w4">예산변경사유<input data-m="reason" value="${esc(m.reason)}" placeholder="예: 사업 취소 및 변경"></label>
    </div>
    <div class="toolbar">
      <div class="seg" data-seg="view">${[['nz', '0원 빼고 전체'], ['diff', '금액이 바뀐 줄'], ['on', '체크한 줄'], ['all', '전체']].map(([k, l]) => `<button data-v="${k}" class="${D.view === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <button class="btn sm" data-act="checkDiff">바뀐 줄 모두 체크</button><button class="btn sm" data-act="uncheckAll">체크 모두 풀기</button>
      <div class="sum" id="sum"></div>
    </div>
    <div class="sheet"><table class="form chu">
      <colgroup><col style="width:34px"><col style="width:10%"><col style="width:10%"><col style="width:12%"><col style="width:150px"><col style="width:100px"><col style="width:130px"><col><col style="width:9%"></colgroup>
      <thead><tr><th>✓</th><th>세부사업</th><th>세부항목</th><th>산출내역</th><th>추경요구액<br>(A)</th><th>기정예산액<br>(B)</th><th>증 감<br>(A-B)</th><th>산출기초 (단가×인원×횟수)</th><th>비고</th></tr></thead>
      <tbody>${vis.map((r, i) => chuRowHtml(r, vis[i - 1])).join('') || `<tr><td colspan="9" class="c muted" style="padding:20px">이 보기에서는 보여 줄 줄이 없어요.</td></tr>`}</tbody>
    </table></div>
    <datalist id="basisList"><option value="사업취소"><option value="집행잔액 감액"><option value="사업 변경"><option value="사업 확대"><option value="단가 상승"></datalist>
    <p class="foot">합계는 체크한 ${t.n}줄 기준이에요. 금액은 원 단위로 써요(서식의 '천원' 표기는 '원'으로 바꿔 내보내요).</p>` : ''}`;
  }
  function chuSumHtml() {
    const t = chuTotals(S.chu);
    return `<div>내보낼 줄<b>${t.n}</b></div><div>추경요구액(A)<b>${won(t.A)}</b></div><div>기정예산액(B)<b>${won(t.B)}</b></div><div>증감(A-B)<b>${deltaHtml(t.A - t.B)}</b></div>`;
  }

  // 한 줄의 값이 바뀌면 계산하고, 지금 입력 중인 칸은 건드리지 않고 나머지만 새로 써요
  // 고정(체크)한 칸은 그대로 두고 나머지 칸을 맞춰요. 계산은 본예산과 같은 core.js bonRecalc를 써요(요구금액 자리에 추경요구액 A).
  function chuRecalc(r, k) {
    r.amount = Math.round(toNum(r.A));
    C.bonRecalc(r, k);
    r.A = Math.round(toNum(r.amount)); delete r.amount; delete r.target; delete r.formulaAuto;
    r.basisAuto = true;
  }
  function chuApply(r, k, val) {
    if (k === 'include') { r.include = !!val; return; }
    const B = Math.round(toNum(r.B));
    if (k === 'A') { r.A = Math.round(toNum(val)); r.plus = ''; if (!(r.fix && r.fix.amount)) r.lock = 'amount'; chuRecalc(r, 'amount'); }
    else if (k === 'plus') {
      const p = signNum(val); r.A = B + p; r.plus = p || '';
      if (!(r.fix && r.fix.amount)) r.lock = 'amount';
      chuRecalc(r, 'amount');
      if (r.plus !== '') r.plus = r.A - B; // 올림으로 추경요구액이 바뀌면 증감도 맞춰요
    }
    else if (k === 'price') { r.price = toNum(val) || ''; r.lock = r.price ? 'price' : 'amount'; chuRecalc(r, 'price'); if (r.plus !== '') r.plus = r.A - B; }
    else if (k === 'people' || k === 'times') { r[k] = posInt(val) || ''; chuRecalc(r, k); if (r.plus !== '') r.plus = r.A - B; }
    else if (k === 'basis') { r.basis = val; r.basisAuto = !String(val).trim() ? true : false; return; }
    else r[k] = val;
    if (Math.round(toNum(r.A)) !== B) r.include = true;
  }
  function chuRefresh(tr, r) {
    const act = document.activeElement;
    const set = (k, v) => { const el = tr.querySelector(`[data-k="${k}"]`); if (el && el !== act) el.value = v; };
    set('A', won(r.A)); set('plus', signWon(r.plus)); set('price', r.price ? won(r.price) : '');
    set('people', r.people || ''); set('times', r.times || ''); set('basis', C.chuBasis(r));
    const auto = r.basisAuto !== false && toNum(r.price);
    const adj = tr.querySelector('[data-out="adj"]'); if (adj) adj.textContent = r.adjNote || '';
    tr.querySelector('[data-out="auto"]').textContent = auto ? '자동' : '';
    tr.querySelector('[data-out="delta"]').innerHTML = deltaHtml(Math.round(toNum(r.A)) - Math.round(toNum(r.B)));
    tr.querySelector('[data-k="include"]').checked = !!r.include;
    tr.classList.toggle('off', !r.include);
    const sum = $('#sum'); if (sum) sum.innerHTML = chuSumHtml();
  }

  // ------------------------------------------------------------ 본예산 모드
  function bonApply(r, k, val) {
    // 고정(체크)한 칸은 그대로 두고, 나머지 칸 중 하나를 다시 계산해요(core.js bonRecalc)
    if (k === 'target') { r.amount = Math.round(toNum(val)); r.target = r.amount; if (!(r.fix && r.fix.amount)) r.lock = 'amount'; return C.bonRecalc(r, 'amount'); }
    if (k === 'price') { r.price = toNum(val) || ''; r.lock = r.price ? 'price' : 'amount'; return C.bonRecalc(r, 'price'); }
    if (k === 'people' || k === 'times') { r[k] = posInt(val) || ''; return C.bonRecalc(r, k); }
    if (k === 'formula') { r.formula = val; r.formulaAuto = !String(val).trim(); return; }
    r[k] = val;
  }
  // 한 줄만 다시 그려요(표 스크롤·줄 색은 그대로)
  function redrawRow(tr, r) {
    const rows = S[S.mode].rows; const i = rows.indexOf(r); const cls = tr.className;
    tr.outerHTML = S.mode === 'sung' ? sungRowHtml(r, i, rows) : bonRowHtml(r, i, rows);
    const nt = document.querySelector(`tr[data-id="${r.id}"]`); if (nt) nt.className = cls;
    const sum = $('#sum'); if (sum) sum.innerHTML = rowSumHtml();
  }
  const rowSumHtml = () => (S.mode === 'sung' ? sungSumHtml() : bonSumHtml());
  function bonRefresh(tr, r) {
    const act = document.activeElement;
    const set = (k, v) => { const el = tr.querySelector(`[data-k="${k}"]`); if (el && el !== act) el.value = v; };
    set('target', won(r.amount)); set('price', r.price ? won(r.price) : ''); set('people', r.people || ''); set('times', r.times || '');
    set('formula', C.bonFormula(r));
    tr.querySelector('[data-out="auto"]').textContent = r.formulaAuto !== false && toNum(r.price) ? '자동' : '';
    tr.querySelector('[data-out="adj"]').textContent = r.adjNote || '';
    const sum = $('#sum'); if (sum) sum.innerHTML = rowSumHtml();
  }
  function bonSumHtml() {
    const rows = S.bon.rows; const tot = rows.reduce((a, r) => a + Math.round(toNum(r.amount)), 0);
    const ref = rows.reduce((a, r) => a + (r.ref ? toNum(r.ref.budget) : 0), 0);
    const noFormula = rows.filter((r) => toNum(r.amount) && !C.bonFormula(r)).length;
    return `<div>줄 수<b>${rows.length}</b></div><div>요구금액 합계<b>${won(tot)}</b></div><div>올해 예산현액 합계<b>${won(ref)}</b></div><div>산출식 빈 줄<b class="${noFormula ? 'down' : ''}">${noFormula}</b></div>${S.bon.last ? `<div>새 항목<b class="newc">${rows.filter((r) => r.isNew).length}</b></div><div>작년에만<b>${(S.bon.gone || []).length}</b></div>` : ''}`;
  }
  const fixed = (r, f) => (r.fix && r.fix[f] ? ' fixed' : '');
  const fixBox = (r, f) => `<label class="fix" title="체크하면 고정돼서 자동 계산으로 바뀌지 않아요"><input type="checkbox" data-fix="${f}" ${r.fix && r.fix[f] ? 'checked' : ''}><span>고정</span></label>`;
  const bonCalcHtml = (r) => `<div class="calc${(r.extra || []).length ? ' has-x' : ''}">
      ${fixBox(r, 'price')}<input class="${fixed(r, 'price').trim()}" data-k="price" placeholder="단가" value="${esc(r.price ? won(r.price) : '')}" inputmode="numeric"><span>원×</span>
      ${fixBox(r, 'people')}<input class="s${fixed(r, 'people')}" data-k="people" placeholder="인원" value="${esc(r.people || '')}" inputmode="numeric">${unitSel(PEOPLE_UNITS, r.peopleUnit, 'peopleUnit')}<span>×</span>
      ${(r.extra || []).map((x, i) => `<span class="xf"><input class="s" data-x="${i}" placeholder="수" value="${esc(x.n || '')}" inputmode="numeric"><select data-xu="${i}">${TIMES_UNITS.map((u) => `<option ${u === x.u ? 'selected' : ''}>${u}</option>`).join('')}</select><button class="xdel" data-act="delFactor" data-i="${i}" title="이 곱하기 칸 빼기">✕</button></span><span>×</span>`).join('')}
      ${fixBox(r, 'times')}<input class="s${fixed(r, 'times')}" data-k="times" placeholder="횟수" value="${esc(r.times || '')}" inputmode="numeric">${unitSel(TIMES_UNITS, r.timesUnit, 'timesUnit')}
      ${(r.extra || []).length < 3 ? '<button class="btn sm addf" data-act="addFactor" title="곱할 칸(월·일·시간 등)을 하나 더 넣어요">＋</button>' : ''}
    </div>`;
  function bonRowHtml(r, i, all) {
    const auto = r.formulaAuto !== false && toNum(r.price);
    const inp = (k, ph) => `<input class="t" size="4" data-k="${k}" value="${esc(r[k])}" placeholder="${ph || ''}">`;
    const L = r.lastRef;
    const tag = r.isNew ? '<span class="tag new">새 항목</span>' : r.revived ? '<span class="tag gone">작년에서 다시 넣음</span>' : '';
    return `<tr data-id="${r.id}" class="${grpClass(r, all[i - 1])}${r.isNew ? ' is-new' : ''}${r.revived ? ' is-revived' : ''}${sel.has(r.id) ? ' sel' : ''}">
      <td class="c pick"><input type="checkbox" data-sel ${sel.has(r.id) ? 'checked' : ''} title="여러 줄을 골라 한꺼번에 지울 수 있어요"></td>
      <td>${inp('policy')}</td><td>${inp('unit')}</td><td>${inp('sub')}</td><td>${inp('item')}</td><td>${inp('cost')}</td><td>${inp('name')}${tag}</td>
      <td>${bonCalcHtml(r)}<div class="btxt"><input data-k="formula" value="${esc(C.bonFormula(r))}" placeholder="인원·횟수를 넣으면 자동으로 써져요"><span class="auto" data-out="auto">${auto ? '자동' : ''}</span></div></td>
      <td class="num"><div class="amtrow">${fixBox(r, 'amount')}<input class="amt${fixed(r, 'amount')}" data-k="target" value="${won(r.amount)}" inputmode="numeric"></div>
        <span class="adj" data-out="adj">${esc(r.adjNote || '')}</span>
        ${r.ref ? `<span class="hint">올해 ${won(r.ref.budget)} · 집행 ${won(r.ref.committed)}</span>` : ''}
        ${L ? `<span class="hint last" title="${esc(L.formula || '')}">작년 ${L.kind === 'req' ? '요구' : '예산'} ${won(L.amount)}</span>` : ''}</td>
      <td>${inp('owner', '예: 홍길동')}</td>
      <td class="rowact"><button class="btn sm" data-act="addBelow" title="아래에 같은 사업으로 줄 추가">＋</button><button class="btn sm" data-act="del" title="이 줄 삭제">－</button></td>
    </tr>`;
  }
  // 여러 줄 고르기: 줄의 빈 곳이나 맨 앞 체크칸을 누르면 골라지고, Shift를 누르고 누르면 사이 줄이 한꺼번에 골라져요.
  const sel = new Set(); let selAnchor = null;
  function selBarHtml() {
    const n = S.bon.rows.filter((r) => sel.has(r.id)).length;
    return `<span class="muted">줄의 빈 곳을 눌러 여러 줄을 골라요(Shift: 사이 모두)</span>
      <span class="seln ${n ? 'on' : ''}">고른 줄 <b>${n}</b></span>
      <button class="btn sm danger" data-act="delSel" ${n ? '' : 'disabled'}>고른 줄 삭제</button><button class="btn sm" data-act="clearSel" ${n ? '' : 'disabled'}>고르기 풀기</button>`;
  }
  function paintSel() {
    document.querySelectorAll('table.bon tr[data-id]').forEach((tr) => { const on = sel.has(tr.dataset.id); tr.classList.toggle('sel', on); const c = tr.querySelector('[data-sel]'); if (c) c.checked = on; });
    const all = $('[data-selall]'); const n = S.bon.rows.filter((r) => sel.has(r.id)).length;
    if (all) { all.checked = n > 0 && n === S.bon.rows.length; all.indeterminate = n > 0 && n < S.bon.rows.length; }
    const bar = $('#selbar'); if (bar) bar.innerHTML = selBarHtml();
  }
  function toggleSel(id, shift) {
    const rows = S.bon.rows;
    if (shift && selAnchor && rows.some((r) => r.id === selAnchor)) {
      const a = rows.findIndex((r) => r.id === selAnchor), b = rows.findIndex((r) => r.id === id);
      const on = !sel.has(id) || sel.has(selAnchor);
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) on ? sel.add(rows[i].id) : sel.delete(rows[i].id);
    } else { sel.has(id) ? sel.delete(id) : sel.add(id); }
    selAnchor = id; paintSel();
  }
  function renderBon() {
    const D = S.bon; const m = D.meta;
    return `
    <div class="page-head"><div><h2>본예산 편성 요구서</h2><p>사업관리카드 항목이 본예산 요구서식 순서대로 들어가요. 요구금액의 시작값은 올해 예산현액이에요.</p></div>
      <div class="head-act"><button class="btn" data-act="reset" ${D.rows.length ? '' : 'disabled'}>새로 시작</button><button class="btn" data-act="pick">사업관리카드 불러오기</button><button class="btn primary" data-act="export" ${D.rows.length ? '' : 'disabled'}>엑셀로 내보내기</button></div></div>
    <details class="how" ${D.rows.length ? '' : 'open'}><summary>사용법</summary><ol>
      <li>사업관리카드(예산) 엑셀을 끌어다 놓거나 [파일 고르기]로 넣어요. 올해 예산이 있는 항목이 들어가요.</li>
      <li>(선택) <b>작년도 파일</b> 칸에 작년 본예산 요구서나 작년 사업관리카드를 넣으면 작년 금액·산출식이 반영되고 새 항목·작년에만 있던 항목이 표시돼요. 자세한 건 그 옆 [참고사항]을 눌러 봐요.</li>
      <li>필요 없는 줄은 [－], 더할 줄은 [＋](바로 아래에 같은 사업으로) 또는 맨 아래 [빈 줄 추가]를 눌러요. 여러 줄은 줄의 빈 곳(또는 맨 앞 체크칸)을 눌러 고르고 [고른 줄 삭제]로 한꺼번에 지워요. Shift를 누르고 누르면 사이 줄이 모두 골라져요.</li>
      <li><b>요구금액</b>을 적고 <b>인원·횟수(개수)</b>를 넣으면 단가가 저절로 계산돼요. 딱 나눠떨어지지 않으면 단가를 원 단위로 올리고 요구금액을 산출식 결과로 맞춰요(주황 글씨로 알려 줘요).</li>
      <li>단가를 직접 적으면 단가×인원×횟수가 요구금액이 돼요.</li>
      <li>산출식 끝의 <b>[＋]</b>를 누르면 곱할 칸(월·일·시간 등)이 하나 더 생겨요(최대 3개). 예) 25,000원×2명×12월×2회. 칸 옆 ✕로 빼요.</li>
      <li><b>고정</b>: 요구금액·단가·인원·횟수 옆 체크칸을 체크하면 그 칸은 자동 계산으로 바뀌지 않고, 체크하지 않은 칸이 다시 계산돼요. 예) 요구금액과 단가를 고정하고 인원을 바꾸면 횟수가 계산돼요.</li>
      <li>사업담당자·제출 기한을 채우고 [엑셀로 내보내기]를 눌러요.</li>
      <li>중간에 멈춰도 돼요. 내보낸 엑셀을 나중에 다시 넣으면 하던 작업이 이어서 열려요. 자세한 건 위쪽 [가이드]를 눌러 봐요.</li>
    </ol></details>
    ${dropHtml(D, 'bon')}
    ${lastBarHtml(D)}
    ${D.rows.length || D.source ? `
    <div class="meta">
      <label class="w2">제목<input data-m="title" value="${esc(m.title)}"></label>
      <label>사업담당자<input data-m="owner" value="${esc(m.owner)}" placeholder="예: 홍길동"></label>
      <label>제출 기한<input data-m="deadline" value="${esc(m.deadline)}" placeholder="예: 2026.12.21.(월)"></label>
      <label class="w4">안내 줄(서식 위쪽 ** 줄)<input data-m="extra" value="${esc(m.extra)}"></label>
    </div>
    <div class="toolbar"><div class="selbar" id="selbar">${selBarHtml()}</div><div class="sum" id="sum">${bonSumHtml()}</div></div>
    <div class="sheet"><table class="form bon">
      <colgroup><col style="width:28px"><col style="width:4.5%"><col style="width:4.5%"><col style="width:9.5%"><col style="width:8.5%"><col style="width:7.5%"><col style="width:9.5%"><col><col style="width:140px"><col style="width:6%"><col style="width:64px"></colgroup>
      <thead><tr><th class="pick"><input type="checkbox" data-selall title="모두 고르기"></th><th>정책사업</th><th>단위사업</th><th class="pink">세부사업명</th><th>세부항목명</th><th>원가통계비목명</th><th>산출내역</th><th>산출식 (단가×인원×횟수)</th><th>요구금액</th><th>사업담당자</th><th></th></tr></thead>
      <tbody>${D.rows.map(bonRowHtml).join('')}</tbody>
    </table><div class="addbar"><button class="btn sm" data-act="addEnd">＋ 맨 아래에 빈 줄 추가</button></div></div>
    ${goneHtml(D)}
    <p class="foot">정책사업·단위사업은 서식 안내대로 비워 둬도 돼요. 위의 사업담당자에 이름을 적으면 표의 사업담당자 칸에 바로 들어가요(줄마다 다른 이름을 적은 칸은 그대로예요).</p>` : ''}`;
  }
  function bonNote(m) {
    const lines = [`** 사업담당자: ${m.owner || ''}  (인)`];
    if (m.deadline) lines.push(`** ${m.deadline} 까지 기일엄수 제출하여 주시기 바랍니다.`);
    if (m.extra) lines.push(m.extra);
    return lines.join('\n');
  }

  // ------------------------------------------------------------ 성립전예산 모드
  // 근거: 학교회계 규칙 제15조②, 2027 학교회계 예산편성 기본지침 36·37쪽(요건·절차), 348쪽(에듀파인 메뉴)
  const FUNDS = ['목적사업비전입금', '총액배분사업비', '지자체 보조금·지원금', '수익자부담경비', '학교발전기금전입금', '다른학교회계전입금', '기타지원금'];
  const CHECK_LABEL = {
    purpose: '용도가 정해진 돈이에요(목적이 적힌 교부 공문이 있어요)',
    full: '필요한 돈 전액이 교부됐거나, 교부 예정 총액이 통보됐어요',
    council: '(수익자부담경비) 1인당 징수한도액 등을 운영위원회에서 미리 심의했어요',
    urgent: '다음 추경까지 기다리면 늦어요(시간이 넉넉하면 다음 추경에 편성해요)',
  };
  function sungReq(D) {
    const need = C.sungNeed(D.meta.fund); const c = D.checks || {};
    return { need, ok: need.every((k) => c[k]), ben: D.meta.fund === C.SUNG_BEN };
  }
  function sungReqHtml(D) {
    const q = sungReq(D); const c = D.checks || {};
    const box = (k) => { const off = !(k === 'urgent' || q.need.includes(k)); return `<label class="${off ? 'na' : ''}"><input type="checkbox" data-c="${k}" ${c[k] && !off ? 'checked' : ''} ${off ? 'disabled' : ''}> ${CHECK_LABEL[k]}</label>`; };
    return `<h3>② 성립전으로 써도 되는지 확인 <span class="muted">(기본지침 36쪽)</span></h3>
      ${['purpose', 'full', 'council', 'urgent'].map(box).join('')}
      <span class="reqst ${q.ok ? 'ok' : ''}">${q.ok ? '✓ 성립전예산 요건을 갖췄어요.' : (q.ben ? '수익자부담경비는 운영위원회 사전 심의를 거친 것만 성립전으로 쓸 수 있어요.' : '용도가 정해지고 전액이 교부된 돈만 성립전으로 쓸 수 있어요.')} 체크한 내용은 내보낸 파일의 '집행 요건 확인'에 함께 적혀요.</span>`;
  }
  function sungSumHtml() {
    const D = S.sung; const t = C.sungTotals(D);
    const noFormula = D.rows.filter((r) => toNum(r.amount) && !C.bonFormula(r)).length;
    const st = t.diff === 0 ? `<b class="okc">0 (일치)</b>` : `<b class="down">${t.diff > 0 ? '' : '△'}${won(Math.abs(t.diff))}</b>`;
    return `<div>줄 수<b>${D.rows.length}</b></div><div>교부액(세입)<b>${won(t.inc)}</b></div><div>편성 합계(세출)<b>${won(t.out)}</b></div><div>${t.diff < 0 ? '넘친 금액' : '남은 금액'}${st}</div><div>산출식 빈 줄<b class="${noFormula ? 'down' : ''}">${noFormula}</b></div>`;
  }
  function sungRowHtml(r, i, all) {
    const auto = r.formulaAuto !== false && toNum(r.price);
    const inp = (k, ph, list) => `<input class="t" size="4" data-k="${k}" value="${esc(r[k])}" placeholder="${ph || ''}"${list ? ` list="${list}"` : ''}>`;
    return `<tr data-id="${r.id}" class="${grpClass(r, all[i - 1])}">
      <td>${inp('sub', '', 'subList')}</td><td>${inp('item', '', 'itemList')}</td><td>${inp('cost', '', 'costList')}</td><td>${inp('name')}</td>
      <td>${bonCalcHtml(r)}<div class="btxt"><input data-k="formula" value="${esc(C.bonFormula(r))}" placeholder="단가·인원·횟수를 넣으면 자동으로 써져요"><span class="auto" data-out="auto">${auto ? '자동' : ''}</span></div></td>
      <td class="num"><div class="amtrow">${fixBox(r, 'amount')}<input class="amt${fixed(r, 'amount')}" data-k="target" value="${won(r.amount)}" inputmode="numeric"></div>
        <span class="adj" data-out="adj">${esc(r.adjNote || '')}</span></td>
      <td>${inp('owner', '예: 홍길동')}</td>
      <td class="rowact"><button class="btn sm" data-act="addBelow" title="아래에 같은 사업으로 줄 추가">＋</button><button class="btn sm" data-act="del" title="이 줄 삭제">－</button></td>
    </tr>`;
  }
  function sungRowNew(from) {
    const r = bonRowFrom({ sub: from && from.sub, item: from && from.item, cost: from && from.cost, budget: null });
    r.ref = null; r.target = 0; r.amount = 0; r.owner = S.sung.meta.owner || ''; return r;
  }
  function renderSung() {
    const D = S.sung; const m = D.meta; const P = D.picks || { sub: [], item: [], cost: [] };
    if (!D.rows.length) D.rows.push(sungRowNew());
    const opt = (list) => list.map((x) => `<option value="${esc(x)}">`).join('');
    const src = D.source;
    const srcBar = src ? `<div class="loaded" data-drop>${src.resumed
      ? `이어서 연 파일: <b>${esc(src.resumed)}</b> · <span class="stamp">이 파일 마지막 저장 ${esc(when(src.savedAt) || '알 수 없음')}</span>`
      : `불러온 카드: <b>${esc(src.name)}</b> · 세부사업 이름을 고를 때만 써요 · ${src.count}개 항목`}${src.lastExport ? ` · <span class="stamp">마지막 내보내기 ${esc(when(src.lastExport.at))} (${esc(src.lastExport.name)})</span>` : ''}
        <span class="sp"></span><button class="btn sm" data-act="pick">다른 카드 불러오기</button></div>`
      : `<div class="loaded hintbar" data-drop>사업관리카드를 넣지 않아도 돼요. 넣으면 표의 세부사업·세부항목·비목 칸에서 이름을 골라 쓸 수 있어요. 이 프로그램으로 내보낸 성립전 요구서를 넣으면 이어서 작업해요.<span class="sp"></span><button class="btn sm" data-act="pick">파일 고르기</button></div>`;
    return `
    <div class="page-head"><div><h2>성립전예산 편성 요구서</h2><p>용도가 정해진 돈이 추경 전에 내려왔을 때, 받은 돈(세입)만큼 쓸 곳(세출)을 짜요. 세입과 세출 합계가 같아야 내보낼 수 있어요.</p></div>
      <div class="head-act"><button class="btn" data-act="reset">새로 시작</button><button class="btn" data-act="pick">사업관리카드 불러오기(선택)</button><button class="btn primary" data-act="export">엑셀로 내보내기</button></div></div>
    <details class="how" ${D.rows.some((r) => toNum(r.amount)) ? '' : 'open'}><summary>사용법</summary><ol>
      <li><b>받은 돈(세입)</b>: 교부 공문을 보고 재원 종류, 사업명, 교부액, 공문 번호·날짜를 적어요. 1·2차로 나눠 내려와도 교부 예정 총액이 통보됐으면 그 총액으로 편성할 수 있어요(기본지침 350쪽 Q9).</li>
      <li><b>요건 확인</b>: 성립전예산은 용도가 정해지고 전액 교부된 돈, 또는 운영위원회 심의를 미리 거친 수익자부담경비만 쓸 수 있어요. 해당하는 칸을 체크해요.</li>
      <li><b>쓸 곳(세출)</b>: 본예산과 같은 방법이에요. 단가·인원·횟수를 넣으면 산출식이 써지고, <b>고정</b> 체크와 산출식 [＋]도 똑같이 써요.</li>
      <li>위쪽 <b>남은 금액</b>이 0이 되면(세입 = 세출) [엑셀로 내보내기]를 눌러요.</li>
      <li>내보낸 뒤 K-에듀파인 [예산관리] → [예산운영] → [성립전예산관리]에 등록하고 결재해요. 성립전 편성 내역은 <b>다음 추경에 꼭 반영</b>해요.</li>
    </ol></details>
    ${srcBar}
    <div class="src">
      <h3>① 받은 돈(세입)</h3>
      <label>재원 종류<select data-m="fund">${FUNDS.map((f) => `<option ${f === m.fund ? 'selected' : ''}>${f}</option>`).join('')}</select></label>
      <label class="w2">사업명(교부 공문 제목)<input data-m="biz" value="${esc(m.biz)}" placeholder="예: 2027. 학생 체육활동 활성화 지원"></label>
      <label>교부액(원)<input class="amtin" data-m="amount" value="${m.amount !== '' ? won(m.amount) : ''}" placeholder="0" inputmode="numeric"></label>
      <label>교부 공문 번호<input data-m="docNo" value="${esc(m.docNo)}" placeholder="예: 체육건강과-1234"></label>
      <label>공문 날짜<input data-m="docDate" value="${esc(m.docDate)}" placeholder="예: 2027. 4. 3."></label>
      <label>부서 및 담당자<input data-m="person" value="${esc(m.person)}" placeholder="예: 체육부 홍길동"></label>
      <label>집행(정산) 기한<input data-m="due" value="${esc(m.due)}" placeholder="예: 2027. 12. 10."></label>
      <label class="w4">제목<input data-m="title" value="${esc(m.title)}"></label>
    </div>
    <div class="req" id="req">${sungReqHtml(D)}</div>
    <div class="toolbar"><span class="muted">③ 쓸 곳(세출) · 사업담당자 <input class="ownerin" data-m="owner" value="${esc(m.owner)}" placeholder="예: 홍길동"></span><div class="sum" id="sum">${sungSumHtml()}</div></div>
    <div class="sheet"><table class="form bon sung">
      <colgroup><col style="width:12%"><col style="width:10%"><col style="width:9%"><col style="width:13%"><col><col style="width:140px"><col style="width:7%"><col style="width:64px"></colgroup>
      <thead><tr><th class="pink">세부사업명</th><th>세부항목명</th><th>원가통계비목명</th><th>산출내역</th><th>산출식 (단가×인원×횟수)</th><th>편성금액</th><th>사업담당자</th><th></th></tr></thead>
      <tbody>${D.rows.map(sungRowHtml).join('')}</tbody>
    </table><div class="addbar"><button class="btn sm" data-act="addEnd">＋ 맨 아래에 빈 줄 추가</button></div></div>
    <datalist id="subList">${opt(P.sub)}</datalist><datalist id="itemList">${opt(P.item)}</datalist><datalist id="costList">${opt(P.cost)}</datalist>
    <div class="after"><b>내보낸 뒤</b>: K-에듀파인 [예산관리] → [예산운영] → [성립전예산관리]에 같은 내용을 등록하고 결재해요(기본지침 348쪽). 성립전예산은 <b>다음 추경에 반드시 반영</b>해야 해요(학교회계 규칙 제15조). 추경예산안확정 결재 중에는 성립전 편성이 안 돼요.</div>`;
  }

  // ------------------------------------------------------------ 그리기·이벤트
  const PRIVACY = `<p class="foot">작업 내용은 이 PC의 사용자 폴더(%APPDATA%\\예산 요구서 작성 프로그램\\작업)에만 자동 저장되고 인터넷으로 보내지 않아요(인터넷은 새 버전 확인에만 써요). 지우려면 [새로 시작]을 눌러요. 내보낸 엑셀에는 담당자 이름이 들어가니 학교 보관 규칙대로 관리해 주세요.</p>`;
  function render() {
    if (sel.size) { const ids = new Set(S.bon.rows.map((r) => r.id)); [...sel].forEach((id) => { if (!ids.has(id)) sel.delete(id); }); }
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.mode === S.mode));
    // 같은 탭을 다시 그릴 때(줄 삭제·추가 등)는 보던 자리(화면·표 스크롤)를 그대로 지켜요
    const main = $('#main'); const sheet0 = $('.sheet');
    const keep = lastRenderMode === S.mode ? { main: main.scrollTop, top: sheet0 ? sheet0.scrollTop : 0, left: sheet0 ? sheet0.scrollLeft : 0 } : null;
    main.innerHTML = (S.mode === 'chu' ? renderChu() : S.mode === 'sung' ? renderSung() : renderBon()) + PRIVACY;
    const sum = $('#sum'); if (sum && S.mode === 'chu') sum.innerHTML = chuSumHtml();
    if (keep) { main.scrollTop = keep.main; const sh = $('.sheet'); if (sh) { sh.scrollTop = keep.top; sh.scrollLeft = keep.left; } }
    lastRenderMode = S.mode;
  }
  let lastRenderMode = null;
  const rowOf = (el) => { const tr = el.closest('tr[data-id]'); return tr ? { tr, r: S[S.mode].rows.find((x) => x.id === tr.dataset.id) } : {}; };

  document.addEventListener('click', async (e) => {
    const tab = e.target.closest('#tabs button');
    if (tab) { S.mode = tab.dataset.mode; save(); render(); return; }
    const seg = e.target.closest('[data-seg] button');
    if (seg) { S.chu.view = seg.dataset.v; save(); render(); return; }
    if (S.mode === 'bon') {
      const t = e.target;
      if (t.matches('[data-selall]')) { if (t.checked) S.bon.rows.forEach((r) => sel.add(r.id)); else sel.clear(); paintSel(); return; }
      if (t.matches('[data-sel]')) { const id = t.closest('tr').dataset.id; toggleSel(id, e.shiftKey); return; }
      const tr = t.closest('table.bon tbody tr[data-id]');
      if (tr && !t.closest('input,select,button,textarea,label')) { toggleSel(tr.dataset.id, e.shiftKey); return; }
    }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act; const D = S[S.mode];
    if (act === 'pick') { $('#filePick').value = ''; $('#filePick').click(); return; }
    if (act === 'toggleNote') {
      lastNoteOpen = !lastNoteOpen; const n = $('.lastnote'); if (n) n.hidden = !lastNoteOpen;
      b.classList.toggle('on', lastNoteOpen); b.setAttribute('aria-expanded', lastNoteOpen); b.querySelector('span').textContent = lastNoteOpen ? '접기 ▴' : '펼치기 ▾'; return;
    }
    if (act === 'clearSel') { sel.clear(); paintSel(); return; }
    if (act === 'delSel') {
      const pick = S.bon.rows.filter((r) => sel.has(r.id)); if (!pick.length) return;
      if (!confirm(`고른 ${pick.length}줄을 지울까요?\n(지운 줄은 되돌릴 수 없어요. 작년에서 다시 넣은 줄은 '작년에만' 목록으로 돌아가요.)`)) return;
      const back = pick.filter((r) => r.revived && S.bon.last).map((r) => Number(r.revived));
      S.bon.rows = S.bon.rows.filter((r) => !sel.has(r.id));
      if (back.length) S.bon.gone = [...(S.bon.gone || []), ...back].sort((a, b) => a - b);
      sel.clear(); save(); render(); toast(`${pick.length}줄을 지웠어요.`); return;
    }
    if (act === 'pickLast') { $('#lastPick').value = ''; $('#lastPick').click(); return; }
    if (act === 'clearLast') {
      if (!confirm('작년도 파일 비교를 뺄까요?\n(이미 채운 산출식·정책·단위사업과 다시 넣은 줄은 그대로 남아요.)')) return;
      S.bon.last = null; applyLast(S.bon, false); save(); render(); toast('작년도 파일 비교를 뺐어요.'); return;
    }
    if (act === 'revive') {
      const j = Number(b.closest('[data-gone]').dataset.gone); const r = revive(S.bon, j);
      save(); render(); if (r) { focusRow(r.id); toast(`'${r.name || r.sub}'을 작년 금액으로 다시 넣었어요.`); } return;
    }
    if (act === 'export') return doExport();
    if (act === 'reset') {
      if (!confirm('이 요구서 작업 내용을 지우고 새로 시작할까요?\n(불러온 카드 원본과 내보낸 엑셀 파일은 그대로예요.)')) return;
      const b = blankState(); S[S.mode] = b[S.mode]; save(); render(); toast('작업 내용을 지웠어요.'); return;
    }
    if (act === 'checkDiff') { D.rows.forEach((r) => { if (Math.round(toNum(r.A)) !== Math.round(toNum(r.B))) r.include = true; }); save(); render(); return; }
    if (act === 'uncheckAll') { D.rows.forEach((r) => { r.include = false; }); save(); render(); return; }
    if (act === 'addEnd' && S.mode === 'sung') { const n = sungRowNew(); D.rows.push(n); save(); render(); focusRow(n.id); return; }
    if (act === 'addEnd') { D.rows.push(bonRowFrom({ budget: null })); D.rows[D.rows.length - 1].ref = null; D.rows[D.rows.length - 1].target = 0; D.rows[D.rows.length - 1].amount = 0; save(); render(); focusRow(D.rows[D.rows.length - 1].id); return; }
    const { tr, r } = rowOf(b); if (!r) return;
    if (act === 'addFactor' || act === 'delFactor') {
      r.extra = Array.isArray(r.extra) ? r.extra : [];
      if (act === 'addFactor') r.extra.push({ n: '', u: '월' }); else r.extra.splice(Number(b.dataset.i), 1);
      if (act === 'delFactor') C.bonRecalc(r, 'extra');
      redrawRow(tr, r); save();
      if (act === 'addFactor') { const el = document.querySelector(`tr[data-id="${r.id}"] [data-x="${r.extra.length - 1}"]`); if (el) el.focus(); }
      return;
    }
    if (act === 'useCommitted' || act === 'useBase') {
      r.A = Math.round(toNum(act === 'useCommitted' ? r.committed : r.B)); r.plus = ''; r.adjNote = ''; if (!(r.fix && r.fix.price)) r.price = ''; r.basisAuto = true;
      if (r.A !== Math.round(toNum(r.B))) r.include = true;
      chuRefresh(tr, r); save(); return;
    }
    if (act === 'del') {
      if (!confirm(`'${r.sub} / ${r.name || '(빈 줄)'}' 줄을 지울까요?`)) return;
      D.rows.splice(D.rows.indexOf(r), 1); sel.delete(r.id);
      if (r.revived && D.last) D.gone = [...(D.gone || []), Number(r.revived)].sort((a, b) => a - b);
      save(); render(); return;
    }
    if (act === 'addBelow' && S.mode === 'sung') { const n = sungRowNew(r); D.rows.splice(D.rows.indexOf(r) + 1, 0, n); save(); render(); focusRow(n.id); return; }
    if (act === 'addBelow') {
      const n = bonRowFrom({ sub: r.sub, item: r.item, cost: r.cost, budget: 0 }); n.ref = null; n.policy = r.policy; n.unit = r.unit;
      D.rows.splice(D.rows.indexOf(r) + 1, 0, n); save(); render(); focusRow(n.id); return;
    }
  });
  function focusRow(id) { const el = document.querySelector(`tr[data-id="${id}"] [data-k="name"]`); if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); } }

  // 글자 칸은 쓰는 즉시, 숫자 칸은 다 쓰고 나갈 때(Enter·Tab) 계산해요
  const NUMK = new Set(['A', 'plus', 'price', 'people', 'times', 'target']);
  // 금액 칸은 쓰는 동안 바로 세 자리마다 쉼표를 넣어요(커서 위치는 숫자 기준으로 지켜요)
  const MONEYK = new Set(['A', 'plus', 'price', 'target']);
  function liveComma(el) {
    const v = el.value; const caret = el.selectionStart == null ? v.length : el.selectionStart;
    const digitsBefore = v.slice(0, caret).replace(/[^\d]/g, '').length;
    const neg = /^\s*[-△]/.test(v) ? '-' : (el.dataset.k === 'plus' && /^\s*\+/.test(v) ? '+' : '');
    const d = v.replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '');
    const out = d ? neg + Number(d).toLocaleString('ko-KR') : neg;
    if (out === v) return;
    el.value = out;
    let pos = neg.length, seen = 0;
    while (pos < out.length && seen < digitsBefore) { if (/\d/.test(out[pos])) seen++; pos++; }
    try { el.setSelectionRange(pos, pos); } catch (err) { /* 무시 */ }
  }
  function onEdit(e) {
    const el = e.target;
    if (el.dataset.c) {
      if (e.type !== 'change') return;
      S.sung.checks = { ...(S.sung.checks || {}), [el.dataset.c]: el.checked };
      $('#req').innerHTML = sungReqHtml(S.sung); save(); return;
    }
    if (S.mode === 'sung' && el.dataset.m) {
      const D = S.sung; const k = el.dataset.m; const before = D.meta[k];
      if (k === 'amount') {
        if (e.type === 'input') liveComma(el);
        D.meta.amount = el.value.trim() === '' ? '' : Math.max(0, Math.round(toNum(el.value)));
        const sum = $('#sum'); if (sum) sum.innerHTML = sungSumHtml();
      } else D.meta[k] = el.value;
      if (k === 'fund') $('#req').innerHTML = sungReqHtml(D);
      if (k === 'owner') D.rows.forEach((r) => {
        if (r.owner && r.owner !== before) return;
        r.owner = el.value; const c = document.querySelector(`tr[data-id="${r.id}"] [data-k="owner"]`); if (c) c.value = el.value;
      });
      save(); return;
    }
    if (el.dataset.m) {
      const D = S[S.mode]; const before = D.meta[el.dataset.m];
      D.meta[el.dataset.m] = el.value;
      // 본예산 위쪽 사업담당자를 고치면, 표에서 비어 있거나 위 이름 그대로인 줄의 사업담당자도 바로 바뀌어요(따로 적은 이름은 그대로)
      if (S.mode === 'bon' && el.dataset.m === 'owner') {
        D.rows.forEach((r) => {
          if (r.owner && r.owner !== before) return;
          r.owner = el.value;
          const c = document.querySelector(`tr[data-id="${r.id}"] [data-k="owner"]`); if (c) c.value = el.value;
        });
      }
      save(); return;
    }
    if (el.dataset.fix) {
      if (e.type !== 'change') return;
      const { tr, r } = rowOf(el); if (!r) return;
      r.fix = { ...(r.fix || {}), [el.dataset.fix]: el.checked };
      const inp = tr.querySelector(`[data-k="${el.dataset.fix === 'amount' ? (S.mode === 'chu' ? 'A' : 'target') : el.dataset.fix}"]`); if (inp) inp.classList.toggle('fixed', el.checked);
      save(); return;
    }
    if (el.dataset.x != null || el.dataset.xu != null) {
      const { tr, r } = rowOf(el); if (!r || !Array.isArray(r.extra)) return;
      if (el.dataset.xu != null) { if (e.type !== 'change') return; r.extra[Number(el.dataset.xu)].u = el.value; bonRefresh(tr, r); save(); return; }
      if (e.type !== 'change') return;
      r.extra[Number(el.dataset.x)].n = posInt(el.value) || ''; el.value = r.extra[Number(el.dataset.x)].n;
      C.bonRecalc(r, 'extra'); bonRefresh(tr, r); save(); return;
    }
    const k = el.dataset.k; if (!k) return;
    if (k === 'withZero') { S.bon.withZero = el.checked; save(); return; }
    if (e.type === 'input' && MONEYK.has(k)) liveComma(el);
    if (e.type === 'input' && (NUMK.has(k) || el.tagName === 'SELECT')) return;
    if (e.type === 'change' && !NUMK.has(k) && el.tagName !== 'SELECT' && el.type !== 'checkbox') return;
    const { tr, r } = rowOf(el); if (!r) return;
    const v = el.type === 'checkbox' ? el.checked : el.value;
    if (S.mode === 'chu') { chuApply(r, k, v); if (k === 'basis') chuRefresh(tr, r); if (e.type === 'change') { if (NUMK.has(k)) el.value = k === 'people' || k === 'times' ? (r[k] || '') : (k === 'plus' ? signWon(r.plus) : (k === 'price' ? (r.price ? won(r.price) : '') : won(r[k]))); chuRefresh(tr, r); } }
    else { bonApply(r, k, v); if (e.type === 'change') { if (k === 'target') el.value = won(r.amount); else if (k === 'price') el.value = r.price ? won(r.price) : ''; else if (k === 'people' || k === 'times') el.value = r[k] || ''; bonRefresh(tr, r); } else if (k === 'formula') bonRefresh(tr, r); }
    save();
  }
  // Shift를 누르고 줄을 누를 때 글자가 파랗게 잡히지 않게 해요
  document.addEventListener('mousedown', (e) => { if (e.shiftKey && S.mode === 'bon' && e.target.closest('table.bon tbody tr[data-id]') && !e.target.closest('input,select,button')) e.preventDefault(); });
  document.addEventListener('input', onEdit);
  document.addEventListener('change', onEdit);
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input[data-k], input[data-x]')) e.target.blur(); });

  $('#filePick').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) loadCard(f); });
  $('#lastPick').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) loadLast(f); });
  // 끌어다 놓기: 창 어디에 놓아도 돼요(페이지가 바뀌지 않게 막아요)
  let dragDepth = 0;
  const dz = () => document.querySelector('[data-drop]');
  window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; const z = dz(); if (z) z.classList.add('over'); });
  window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; const z = dz(); if (z) z.classList.remove('over'); } });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault(); dragDepth = 0; const z = dz(); if (z) z.classList.remove('over');
    const f = e.dataTransfer && e.dataTransfer.files[0];
    if (!f) return;
    if (!/\.(xls|xlsx)$/i.test(f.name)) { toast('엑셀 파일(.xls, .xlsx)만 넣을 수 있어요.', true); return; }
    if (S.mode === 'bon' && e.target.closest && e.target.closest('[data-drop-last]')) { loadLast(f); return; }
    loadCard(f);
  });

  // ------------------------------------------------------------ 내보내기
  async function doExport() {
    const mode = S.mode; const D = S[mode];
    let wb, name;
    const now = new Date(); const p2 = (n) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}_${p2(now.getHours())}${p2(now.getMinutes())}`;
    if (mode === 'chu') {
      if (!D.rows.some((r) => r.include)) { toast('체크한 줄이 없어요. 내보낼 줄을 체크해 주세요.', true); return; }
      wb = C.buildChu(ExcelJS, { meta: { ...D.meta, sheetName: D.meta.dept || '추경예산요구서' }, rows: D.rows });
      name = `추경예산요구서_${D.meta.dept || '부서'}_${stamp}.xlsx`;
    } else if (mode === 'sung') {
      const rows = D.rows.filter((r) => toNum(r.amount) || C.txt(r.sub).trim() || C.txt(r.name).trim()).map((r) => ({ ...r, owner: r.owner || D.meta.owner }));
      const t = C.sungTotals({ meta: D.meta, rows });
      if (!t.inc) { toast('받은 돈(세입)의 교부액을 먼저 적어 주세요.', true); return; }
      if (!rows.length) { toast('쓸 곳(세출) 줄이 없어요.', true); return; }
      if (t.diff !== 0) { toast(`교부액(세입)과 편성 합계(세출)가 ${won(Math.abs(t.diff))}원 ${t.diff > 0 ? '모자라요' : '넘쳐요'}. 같게 맞춘 뒤 내보낼 수 있어요.`, true); return; }
      if (!sungReq(D).ok && !confirm('성립전예산 요건 체크가 덜 됐어요. 요건에 맞지 않으면 성립전으로 쓸 수 없어요(기본지침 36쪽).\n그래도 내보낼까요?')) return;
      const empty = rows.filter((r) => toNum(r.amount) && !C.bonFormula(r)).length;
      if (empty && !confirm(`산출식이 비어 있는 줄이 ${empty}개 있어요. 그래도 내보낼까요?`)) return;
      wb = C.buildSung(ExcelJS, { meta: { ...D.meta, sheetName: '성립전예산요구' }, checks: D.checks, rows });
      name = `성립전예산요구서_${D.meta.biz || D.meta.person || '사업'}_${stamp}.xlsx`.replace(/\s+/g, '');
    } else {
      if (!D.rows.length) { toast('줄이 없어요.', true); return; }
      const rows = D.rows.map((r) => ({ ...r, owner: r.owner || D.meta.owner }));
      const empty = rows.filter((r) => toNum(r.amount) && !C.bonFormula(r)).length;
      if (empty && !confirm(`산출식이 비어 있는 줄이 ${empty}개 있어요. 그래도 내보낼까요?`)) return;
      wb = C.buildBon(ExcelJS, { meta: { title: D.meta.title, note: bonNote(D.meta), sheetName: (D.meta.title.match(/^\d{4}/) || [''])[0] + '본예산요구' }, rows });
      name = `본예산편성요구서_${D.meta.owner || '담당자'}_${stamp}.xlsx`;
    }
    const { source, picks, ...keep } = D;
    C.addResume(wb, mode, { ...keep, savedAt: now.toISOString(), source: source ? { name: source.name } : null });
    try {
      const buf = await wb.xlsx.writeBuffer();
      let bin = ''; const u = new Uint8Array(buf);
      for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
      const saved = await api.saveXlsx({ name: name.replace(/[\\/:*?"<>|]/g, '_'), base64: btoa(bin) });
      if (saved) {
        if (D.source) D.source.lastExport = { at: now.getTime(), name: String(saved).split(/[\\/]/).pop() };
        save(); render();
        toast('저장했어요. 이 파일을 다시 넣으면 이어서 작업할 수 있어요: ' + saved); api.showSaved();
      }
    } catch (e) { toast('내보내기 실패: ' + e.message, true); }
  }

  // ------------------------------------------------------------ 시작
  (async () => {
    try {
      const t = await api.loadDraft();
      if (t) { const d = JSON.parse(t); if (d && d.v === 1) { const b = blankState(); S = { ...b, ...d, chu: { ...b.chu, ...d.chu, meta: { ...b.chu.meta, ...(d.chu || {}).meta } }, bon: { ...b.bon, ...d.bon, meta: { ...b.bon.meta, ...(d.bon || {}).meta } }, sung: { ...b.sung, ...d.sung, meta: { ...b.sung.meta, ...(d.sung || {}).meta } } }; } }
    } catch (e) { toast('지난 작업을 읽지 못해 새로 시작해요.', true); }
    try { const v = await api.version(); if (v) $('#ver').textContent = 'v' + v; } catch (e) { /* 무시 */ }
    render();
    $('#guideBtn').addEventListener('click', () => window.Guide.open({ chu: 0, bon: 1, sung: 2 }[S.mode] || 0));
    if (window.Guide.shouldShow()) window.Guide.open(0);
    window.Updater.start();
  })();
})();
