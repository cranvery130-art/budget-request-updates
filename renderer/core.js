// © 2026 양쌤스튜디오 (https://yangssaem.com/) · 만든 곳 표시를 지우지 말아 주세요.
/* 계산·카드 읽기·엑셀 만들기 (화면과 떨어진 순수 기능이라 시험하기 쉬워요) */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- 숫자
  const toNum = (v) => {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    const n = Number(String(v == null ? '' : v).replace(/[,\s원]/g, ''));
    return isFinite(n) ? n : 0;
  };
  const won = (n) => Math.round(toNum(n)).toLocaleString('ko-KR');
  const posInt = (v) => { const n = Math.floor(toNum(v)); return n > 0 ? n : 0; };

  // ---------------------------------------------------------------- 사업관리카드 읽기
  // 카드 첫 칸은 들여쓰기로 세부사업 → 세부항목 → 원가통계비목 순서예요.
  function findCol(rows, from, to, re) {
    for (let r = from; r <= to; r++) for (let c = 0; c < (rows[r] || []).length; c++) if (re.test(String(rows[r][c] ?? '').replace(/\s/g, ''))) return c;
    return -1;
  }
  function parseCard(rows) {
    let h = -1;
    for (let r = 0; r < Math.min(rows.length, 30); r++) if ((rows[r] || []).some((v) => /예산현액/.test(String(v ?? '')))) { h = r; break; }
    if (h < 0) throw new Error("'예산현액' 칸을 찾지 못했어요. K-에듀파인 사업관리카드(예산) 파일이 맞는지 확인해 주세요.");
    const nameCol = Math.max(0, findCol(rows, h, h + 1, /세부사업|원가통계비목/));
    const descCol = findCol(rows, h, h + 1, /^산출내역/);
    const budgetCol = findCol(rows, h, h + 1, /예산현액/);
    const commitCol = findCol(rows, h, h + 1, /원인행위/);
    if (commitCol < 0) throw new Error("'원인행위금액' 칸을 찾지 못했어요.");
    const body = [];
    for (let r = h + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const raw = row[nameCol];
      if (raw == null || String(raw).trim() === '') continue;
      const s = String(raw);
      const name = s.trim();
      if (/^합\s*계$/.test(name)) continue;
      if (/원인행위|지출품의/.test(name)) continue;
      const indent = s.length - s.replace(/^[\s　]+/, '').length;
      body.push({ indent, name, desc: descCol >= 0 ? String(row[descCol] ?? '').trim() : '', budget: toNum(row[budgetCol]), committed: toNum(row[commitCol]) });
    }
    if (!body.length) throw new Error('카드에서 사업 항목을 찾지 못했어요.');
    const levels = [...new Set(body.map((b) => b.indent))].sort((a, b) => a - b);
    const deepest = levels.length - 1;
    const path = [];
    const items = [];
    for (const b of body) {
      const lv = levels.indexOf(b.indent);
      path[lv] = b.name; path.length = lv + 1;
      if (b.desc || (lv === deepest && lv > 0)) {
        items.push({
          sub: path[0] || '', item: lv >= 2 ? path[1] || '' : '', cost: lv >= 1 ? b.name : '',
          name: b.desc || b.name, budget: b.budget, committed: b.committed,
        });
      }
    }
    return items;
  }

  // ---------------------------------------------------------------- 산출기초
  // 순서: 원×명×월(일)(시간)×회  (예: 25,000원×2명×12월=600,000원)
  function basisText(p) {
    const price = toNum(p.price), people = posInt(p.people), times = posInt(p.times);
    if (!price) return '';
    const parts = [`${won(price)}원`];
    if (people) parts.push(`${people}${p.peopleUnit || '명'}`);
    for (const x of extras(p)) parts.push(`${x.n}${x.u || ''}`);
    if (times) parts.push(`${times}${p.timesUnit || '회'}`);
    return `${parts.join('×')}=${won(product(p))}원`;
  }
  // [+]로 더한 곱하기 칸(예: 12월, 3일). 숫자가 있는 것만 계산에 들어가요.
  function extras(p) { return (Array.isArray(p.extra) ? p.extra : []).map((x) => ({ n: posInt(x && x.n), u: (x && x.u) || '' })).filter((x) => x.n); }
  const extraMul = (p) => extras(p).reduce((a, x) => a * x.n, 1);
  function product(p) {
    const price = toNum(p.price); if (!price) return 0;
    return Math.round(price * (posInt(p.people) || 1) * extraMul(p) * (posInt(p.times) || 1));
  }
  // 요구금액을 인원×횟수로 나눠 단가를 구해요. 안 나눠떨어지면 단가를 원 단위로 올리고
  // 요구금액을 산출식 결과로 맞춰요(세출 절상, 식과 금액이 늘 같게).
  function solve(target, people, times) {
    const t = Math.round(toNum(target)); const n = (posInt(people) || 1) * (posInt(times) || 1);
    if (t <= 0) return { price: 0, amount: 0, adjusted: false };
    const price = Math.ceil(t / n);
    const amount = price * n;
    return { price, amount, adjusted: amount !== t };
  }

  // ---------------------------------------------------------------- 본예산: 고정 칸을 뺀 나머지 칸 자동 계산
  // 요구금액 = 단가 × 인원 × 횟수. 칸마다 '고정' 체크가 있고, 고정한 칸은 자동 계산으로 바뀌지 않아요.
  // 방금 고친 칸(k)도 바꾸지 않고, 나머지 칸 중 하나를 아래 순서로 골라 다시 계산해요.
  //  · 요구금액을 고치면: 단가 → 횟수 → 인원
  //  · 단가를 고치면: 요구금액 → 횟수 → 인원
  //  · 인원·횟수를 고치면: 단가가 비었거나 마지막에 요구금액을 적었으면 단가 → 요구금액, 아니면 요구금액 → 단가, 그다음 나머지 수
  // 딱 나눠떨어지지 않으면 올림하고, 요구금액이 고정이 아니면 요구금액을 산출식 결과로 맞춰요(세출 절상). 고정이면 알려만 줘요.
  function bonRecalc(r, k) {
    const fx = r.fix || {};
    const free = (f) => f !== k && !fx[f];
    const A = Math.round(toNum(r.amount)), P = toNum(r.price), N = posInt(r.people), T = posInt(r.times), E = extraMul(r);
    r.adjNote = '';
    let order;
    if (k === 'amount') order = ['price', 'times', 'people'];
    else if (k === 'price') order = ['amount', 'times', 'people'];
    else {
      order = !P || r.lock !== 'price' ? ['price', 'amount'] : ['amount', 'price'];
      if (k === 'extra') order.push('times', 'people'); else order.push(k === 'people' ? 'times' : 'people');
    }
    const t = order.find(free);
    const settle = (prod, what) => {
      if (prod === A) return;
      if (!fx.amount) { r.amount = prod; r.target = prod; r.adjNote = `${won(A)} → ${won(prod)}원 (${what} 올림)`; }
      else r.adjNote = `산출식 결과 ${won(prod)}원이 요구금액과 달라요`;
    };
    if (t === 'amount') { if (P) { r.amount = product(r); r.target = r.amount; } }
    else if (t === 'price') {
      if (A > 0 && (N || T || E > 1)) { const n = (N || 1) * (T || 1) * E; r.price = Math.ceil(A / n); settle(r.price * n, '단가'); } else r.price = '';
    } else if (t === 'people' || t === 'times') {
      const other = (t === 'people' ? (T || 1) : (N || 1)) * E;
      if (A > 0 && P > 0) { const v = Math.max(1, Math.ceil(A / (P * other))); r[t] = v; settle(Math.round(P * v * other), t === 'people' ? '인원' : '횟수'); }
    } else if (P) {
      const prod = product(r); if (prod !== A) r.adjNote = `산출식 결과 ${won(prod)}원이 요구금액과 달라요`;
    }
    r.formulaAuto = true;
    return r;
  }

  // ---------------------------------------------------------------- 엑셀 공통
  const thin = { style: 'thin', color: { argb: 'FF000000' } };
  const BOX = { top: thin, left: thin, bottom: thin, right: thin };
  const NUM = '_-* #,##0_-;\\-* #,##0_-;_-* "-"_-;_-@_-';
  // 글자로만 저장하고, 수식처럼 보이는 글자는 앞에 ' 를 붙여 실행되지 않게 해요
  const txt = (v) => { const s = v == null ? '' : String(v); return /^[=+\-@\t\r]/.test(s) ? "'" + s : s; };

  function mergeRuns(ws, col, startRow, keys) {
    let i = 0;
    while (i < keys.length) {
      let j = i;
      while (j + 1 < keys.length && keys[j + 1] === keys[i] && keys[i] !== '') j++;
      if (j > i) ws.mergeCells(startRow + i, col, startRow + j, col);
      i = j + 1;
    }
  }

  function fitHeight(row, widths, base, lineH) {
    let lines = 1;
    row.eachCell({ includeEmpty: false }, (c, i) => {
      const v = c.value; const t = v == null ? '' : (typeof v === 'object' ? '' : String(v));
      const w = widths[i - 1] || 10;
      for (const part of t.split('\n')) lines = Math.max(lines, Math.ceil((part.length * 1.85) / Math.max(4, w - 1)) || 1);
    });
    row.height = Math.max(base, lineH * lines + 4);
  }

  // ---------------------------------------------------------------- 추가경정예산 요구서
  const CHU_NOTES = [
    ['※ 예산편성 및 집행시 유의사항', true],
    ['ㅇ 산출기초는 구체적으로 순서대로 작성, 산출기초없이 총액으로 편성하지 않도록 함. 또한 산출기초식과 결과값이 틀리는 경우가 없도록 계산에 신중'],
    ['   - 산출기초 순서 : 원×명×월(일)(시간)×회'],
    ["ㅇ 산출기초의 금액 단위는 '원', (목)별 금액단위는 '천원'으로 함.        (예시) 25,000원×2명×12월=600,000원,  20,000원×20종×2회=800,000원"],
    ["   - (목)별 금액단위 계산시 천원단위 미만은 세입예산에서는 절사하고, 세출예산에서는 절상(단, 목적사업비,보조금,수익자부담경비 등 정산재원의 경우 세입·세출액이 일치되도록 '절상'으로 조정하여 편성"],
    ['ㅇ 잦은 추경예산 편성은 최대한 억제'],
    ['ㅇ 법령과 지침 상 명확하지 않은 수당 예산편성 불가', true],
    ['   - 명확한 지급근거없이 어떠한 명목으로도 개인에게 수당 성격으로 지급하는 예산은 편성할 수 없음'],
    ['     예) 소풍교외지도수당, 급식지도수당, 교통지도수당, 시험출제수당, 반편성출제수당, 방학캠프수당 등'],
    ['   - 교육과정에 포함된 교내 각종 경시대회 및 체육대회와 관련된 수당도 편성할 수 없음'],
  ];

  const CHU_W = [13.5, 17.125, 39.5, 23.5, 23.5, 18.25, 54, 19.625];
  const BON_W = [10, 10, 20, 16, 14, 20, 32, 14, 11];
  function chuRowA(r) { return Math.round(toNum(r.A)); }
  function chuBasis(r) { return r.basisAuto !== false && toNum(r.price) ? basisText(r) : (r.basis || ''); }

  function buildChu(ExcelJS, doc) {
    const m = doc.meta || {};
    const rows = (doc.rows || []).filter((r) => r.include);
    const wb = new ExcelJS.Workbook();
    wb.creator = '예산 요구서 작성 프로그램';
    const ws = wb.addWorksheet(String(m.sheetName || '추경예산요구서').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || '추경예산요구서', {
      pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
        margins: { left: 0.5, right: 0.5, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 } },
    });
    ws.columns = CHU_W.map((width) => ({ width }));
    const G = (size, bold) => ({ name: '굴림', size, bold: !!bold });
    ws.getRow(1).height = 15;
    ws.mergeCells('A2:H2');
    const t = ws.getCell('A2'); t.value = txt(m.title || '학교회계 추가경정예산 요구서'); t.font = G(20, true); t.alignment = { horizontal: 'center', vertical: 'middle' }; ws.getRow(2).height = 36.75;
    const line = (r, text) => { ws.mergeCells(`A${r}:H${r}`); const c = ws.getCell(`A${r}`); c.value = txt(text); c.font = G(14); c.alignment = { horizontal: 'left', vertical: 'middle' }; ws.getRow(r).height = 27; };
    line(4, `1. 부서 및 담당자 :  ${m.person || ''}`);
    line(5, `2. 예산변경사유 :  ${m.reason || ''}`);
    line(6, '3. 예산변경내역');
    ws.getRow(7).height = 21;
    ws.getCell('A7').value = txt(`부서명 : ${m.dept || ''}`); ws.getCell('A7').font = G(14); ws.getCell('A7').alignment = { vertical: 'middle' };
    ws.getCell('H7').value = '(금액단위:원)'; ws.getCell('H7').font = G(14); ws.getCell('H7').alignment = { horizontal: 'right', vertical: 'middle' };
    const head = ['세부사업', '세부항목', '산출내역', '추경요구액\n(A)', '기정예산액\n(B)', '증  감\n(A-B)', '산출기초', '비고'];
    const hr = ws.getRow(8); hr.height = 36.75;
    head.forEach((h, i) => { const c = hr.getCell(i + 1); c.value = h; c.font = G(14); c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; c.border = BOX; });
    const first = 9;
    rows.forEach((r, i) => {
      const n = first + i; const row = ws.getRow(n); row.height = 34.5;
      const A = chuRowA(r), B = Math.round(toNum(r.B));
      const vals = [txt(r.sub), txt(r.item), txt(r.name), A, B, { formula: `D${n}-E${n}`, result: A - B }, txt(chuBasis(r)), txt(r.note)];
      vals.forEach((v, k) => {
        const c = row.getCell(k + 1); c.value = v; c.font = G(10); c.border = BOX;
        c.alignment = { horizontal: k === 6 || k === 7 ? 'left' : 'center', vertical: 'middle', wrapText: true };
        if (k >= 3 && k <= 5) { c.numFmt = NUM; c.alignment = { horizontal: 'right', vertical: 'middle' }; }
      });
      fitHeight(row, CHU_W, 34.5, 13);
    });
    const last = first + rows.length - 1;
    // 같은 세부사업·세부항목은 칸을 합쳐요(서식과 같게)
    if (rows.length) {
      mergeRuns(ws, 1, first, rows.map((r) => r.sub || ''));
      mergeRuns(ws, 2, first, rows.map((r) => (r.sub || '') + '\u0001' + (r.item || '')).map((k, i) => (rows[i].item ? k : '')));
    }
    const s = last + 1; const sr = ws.getRow(s); sr.height = 27;
    ws.mergeCells(s, 1, s, 3);
    const totA = rows.reduce((a, r) => a + chuRowA(r), 0), totB = rows.reduce((a, r) => a + Math.round(toNum(r.B)), 0);
    sr.getCell(1).value = '합계';
    sr.getCell(4).value = rows.length ? { formula: `SUM(D${first}:D${last})`, result: totA } : 0;
    sr.getCell(5).value = rows.length ? { formula: `SUM(E${first}:E${last})`, result: totB } : 0;
    sr.getCell(6).value = { formula: `D${s}-E${s}`, result: totA - totB };
    for (let k = 1; k <= 8; k++) {
      const c = sr.getCell(k); c.border = BOX; c.font = G(14, k !== 6);
      c.alignment = { horizontal: k >= 4 && k <= 6 ? 'right' : 'center', vertical: 'middle' };
      if (k >= 4 && k <= 6) c.numFmt = NUM;
    }
    CHU_NOTES.forEach(([text, bold], i) => {
      const r = s + 1 + i; ws.getRow(r).height = text.length > 70 ? 38 : 21;
      ws.mergeCells(r, 1, r, 8);
      const c = ws.getCell(r, 1); c.value = text; c.font = G(12, bold); c.alignment = { vertical: 'middle', wrapText: true };
    });
    ws.pageSetup.printArea = `A1:H${s + CHU_NOTES.length}`;
    return wb;
  }

  // ---------------------------------------------------------------- 본예산 편성 요구서
  function bonFormula(r) { return r.formulaAuto !== false && toNum(r.price) ? basisText(r) : (r.formula || ''); }

  function buildBon(ExcelJS, doc) {
    const m = doc.meta || {};
    const rows = doc.rows || [];
    const wb = new ExcelJS.Workbook();
    wb.creator = '예산 요구서 작성 프로그램';
    const ws = wb.addWorksheet(String(m.sheetName || '본예산요구').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || '본예산요구', {
      pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
        margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 } },
    });
    // 원래 서식보다 조금 넓혀서 긴 사업명·산출식이 잘 보이게 했어요(칸 순서·이름은 같아요)
    ws.columns = BON_W.map((width) => ({ width }));
    const M = (size, bold) => ({ name: '맑은 고딕', size, bold: !!bold });
    ws.getRow(1).height = 12.75;
    ws.mergeCells('A2:I3');
    const t = ws.getCell('A2'); t.value = txt(m.title || '학교회계 본예산 편성 요구서'); t.font = M(12); t.alignment = { horizontal: 'center', vertical: 'middle' };
    t.border = { bottom: { style: 'medium', color: { argb: 'FF000000' } } };
    ws.mergeCells('A4:I4');
    const nt = ws.getCell('A4');
    const note = m.note != null ? m.note : `** 사업담당자: ${m.owner || ''} (인)\n** 정책사업-단위사업 은 생략가능`;
    nt.value = txt(note); nt.font = M(9); nt.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
    ws.getRow(4).height = Math.max(39, 13.5 * (String(note).split('\n').length));
    const head = ['정책사업', '단위사업', '세부사업명', '세부항목명', '원가통계비목명', '산출내역', '산출식', '요구금액', '사업담당자'];
    const hr = ws.getRow(5); hr.height = 18;
    head.forEach((h, i) => {
      const c = hr.getCell(i + 1); c.value = h; c.font = M(9, true); c.border = BOX;
      c.alignment = { horizontal: 'center', vertical: 'middle' };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: i === 2 ? 'FFFF99CC' : 'FFFFFF00' } };
    });
    const first = 6;
    rows.forEach((r, i) => {
      const row = ws.getRow(first + i); row.height = 18;
      const vals = [txt(r.policy), txt(r.unit), txt(r.sub), txt(r.item), txt(r.cost), txt(r.name), txt(bonFormula(r)), Math.round(toNum(r.amount)), txt(r.owner)];
      vals.forEach((v, k) => {
        const c = row.getCell(k + 1); c.value = v; c.font = M(10); c.border = BOX;
        c.alignment = { horizontal: k === 7 ? 'right' : (k === 6 ? 'left' : 'center'), vertical: 'middle', wrapText: true };
        if (k === 7) c.numFmt = '#,##0_ ';
      });
      fitHeight(row, BON_W, 18, 13.5);
    });
    const last = first + rows.length - 1;
    const s = first + rows.length; const sr = ws.getRow(s); sr.height = 19.5;
    ws.mergeCells(s, 1, s, 4);
    const tot = rows.reduce((a, r) => a + Math.round(toNum(r.amount)), 0);
    sr.getCell(1).value = '합   계';
    sr.getCell(8).value = rows.length ? { formula: `SUM(H${first}:H${last})`, result: tot } : 0;
    for (let k = 1; k <= 9; k++) {
      const c = sr.getCell(k); c.border = BOX; c.font = M(10, k === 1 || k === 8);
      c.alignment = { horizontal: k === 8 ? 'right' : 'center', vertical: 'middle' };
      if (k === 8) c.numFmt = '#,##0_ ';
    }
    ws.pageSetup.printArea = `A1:I${s}`;
    ws.pageSetup.printTitlesRow = '5:5';
    return wb;
  }


  // ---------------------------------------------------------------- 성립전예산 편성 요구서
  // 지침에 정해진 서식이 없어서, 세입(교부 내역) → 세출(본예산과 같은 칸) → 세입·세출 확인 → 확인 사항 순서로 만들어요.
  // 근거: 학교회계 규칙 제15조②, 학교회계 예산편성 기본지침 제1장-Ⅴ-5. 성립전예산
  const SUNG_W = [17, 15, 14, 20, 34, 14, 15];
  const SUNG_CHECKS = [
    ['purpose', '용도가 지정된 경비임(목적이 적힌 교부 공문 있음)', 'gov'],
    ['full', '소요 전액이 교부됐거나 교부 예정 총액이 통보됨', 'gov'],
    ['council', '수익자부담경비로 1인당 징수한도액 등을 운영위원회에서 사전 심의함', 'ben'],
    ['urgent', '차기 추경예산 편성 때까지 기다리면 집행 시기를 놓침', 'all'],
  ];
  const SUNG_BEN = '수익자부담경비';
  // 재원에 따라 꼭 갖춰야 할 요건: 교부 경비는 용도 지정+전액 교부, 수익자부담경비는 운영위 사전 심의
  function sungNeed(fund) { return fund === SUNG_BEN ? ['council'] : ['purpose', 'full']; }
  function sungTotals(doc) {
    const rows = doc.rows || [];
    const out = rows.reduce((a, r) => a + Math.round(toNum(r.amount)), 0);
    const inc = Math.round(toNum((doc.meta || {}).amount));
    return { inc, out, diff: inc - out };
  }

  function buildSung(ExcelJS, doc) {
    const m = doc.meta || {}; const ck = doc.checks || {};
    const rows = doc.rows || [];
    const wb = new ExcelJS.Workbook();
    wb.creator = '예산 요구서 작성 프로그램';
    const ws = wb.addWorksheet(String(m.sheetName || '성립전예산요구').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || '성립전예산요구', {
      pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
        margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 } },
    });
    ws.columns = SUNG_W.map((width) => ({ width }));
    const M = (size, bold) => ({ name: '맑은 고딕', size, bold: !!bold });
    const fillH = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F4F8' } };
    ws.getRow(1).height = 12.75;
    ws.mergeCells('A2:G2');
    const t = ws.getCell('A2'); t.value = txt(m.title || '학교회계 성립전예산 편성 요구서'); t.font = M(16, true); t.alignment = { horizontal: 'center', vertical: 'middle' }; ws.getRow(2).height = 32;
    let r = 4;
    const section = (text, unit) => {
      ws.mergeCells(r, 1, r, unit ? 6 : 7); const c = ws.getCell(r, 1); c.value = text; c.font = M(11, true); c.alignment = { vertical: 'middle' };
      if (unit) { const u = ws.getCell(r, 7); u.value = '(금액단위:원)'; u.font = M(9); u.alignment = { horizontal: 'right', vertical: 'middle' }; }
      ws.getRow(r).height = 21; r++;
    };
    const head = (cells) => {
      const row = ws.getRow(r); row.height = 20;
      cells.forEach(([text, from, to]) => { if (to > from) ws.mergeCells(r, from, r, to); const c = row.getCell(from); c.value = text; });
      for (let k = 1; k <= 7; k++) { const c = row.getCell(k); c.font = M(10, true); c.border = BOX; c.fill = fillH; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; }
      r++;
    };
    // 1. 세입
    section('1. 세입(교부 내역)', true);
    head([['재원 종류', 1, 1], ['사업명', 2, 4], ['교부 공문(번호·날짜)', 5, 5], ['교부액', 6, 6], ['집행(정산) 기한', 7, 7]]);
    const incRow = r;
    {
      const row = ws.getRow(r); ws.mergeCells(r, 2, r, 4);
      const doc2 = [m.docNo, m.docDate ? `(${m.docDate})` : ''].filter(Boolean).join(' ');
      const vals = { 1: txt(m.fund), 2: txt(m.biz), 5: txt(doc2), 6: Math.round(toNum(m.amount)), 7: txt(m.due) };
      for (let k = 1; k <= 7; k++) {
        const c = row.getCell(k); if (vals[k] != null) c.value = vals[k]; c.font = M(10); c.border = BOX;
        c.alignment = { horizontal: k === 6 ? 'right' : 'center', vertical: 'middle', wrapText: true };
        if (k === 6) c.numFmt = '#,##0_ ';
      }
      row.height = 30;
      r += 2;
    }
    // 2. 세출
    section('2. 세출(편성 내역)', true);
    head([['세부사업명', 1, 1], ['세부항목명', 2, 2], ['원가통계비목명', 3, 3], ['산출내역', 4, 4], ['산출식', 5, 5], ['편성금액', 6, 6], ['사업담당자', 7, 7]]);
    const first = r;
    rows.forEach((x) => {
      const row = ws.getRow(r); row.height = 18;
      const vals = [txt(x.sub), txt(x.item), txt(x.cost), txt(x.name), txt(bonFormula(x)), Math.round(toNum(x.amount)), txt(x.owner)];
      vals.forEach((v, k) => {
        const c = row.getCell(k + 1); c.value = v; c.font = M(10); c.border = BOX;
        c.alignment = { horizontal: k === 5 ? 'right' : (k === 4 ? 'left' : 'center'), vertical: 'middle', wrapText: true };
        if (k === 5) c.numFmt = '#,##0_ ';
      });
      fitHeight(row, SUNG_W, 18, 13.5); r++;
    });
    const last = r - 1;
    if (rows.length) {
      mergeRuns(ws, 1, first, rows.map((x) => x.sub || ''));
      mergeRuns(ws, 2, first, rows.map((x) => (x.sub || '') + '\u0001' + (x.item || '')).map((k, i) => (rows[i].item ? k : '')));
    }
    const tot = sungTotals(doc);
    const sumRow = r;
    {
      const row = ws.getRow(r); row.height = 20; ws.mergeCells(r, 1, r, 5);
      row.getCell(1).value = '합   계';
      row.getCell(6).value = rows.length ? { formula: `SUM(F${first}:F${last})`, result: tot.out } : 0;
      for (let k = 1; k <= 7; k++) { const c = row.getCell(k); c.border = BOX; c.font = M(10, true); c.alignment = { horizontal: k === 6 ? 'right' : 'center', vertical: 'middle' }; if (k === 6) c.numFmt = '#,##0_ '; }
      r += 2;
    }
    // 3. 세입·세출 확인
    section('3. 세입·세출 확인', true);
    head([['교부액(세입)', 1, 2], ['편성 합계(세출)', 3, 4], ['차액(세입-세출)', 5, 5], ['결과', 6, 7]]);
    {
      const row = ws.getRow(r); row.height = 20; ws.mergeCells(r, 1, r, 2); ws.mergeCells(r, 3, r, 4); ws.mergeCells(r, 6, r, 7);
      row.getCell(1).value = { formula: `F${incRow}`, result: tot.inc };
      row.getCell(3).value = { formula: `F${sumRow}`, result: tot.out };
      row.getCell(5).value = { formula: `A${r}-C${r}`, result: tot.diff };
      row.getCell(6).value = { formula: `IF(E${r}=0,"일치","불일치")`, result: tot.diff === 0 ? '일치' : '불일치' };
      for (let k = 1; k <= 7; k++) { const c = row.getCell(k); c.border = BOX; c.font = M(10, k >= 5); c.alignment = { horizontal: k <= 5 ? 'right' : 'center', vertical: 'middle' }; if (k <= 5) c.numFmt = '#,##0_ '; }
      r += 2;
    }
    // 4. 부서·담당자, 5. 확인 사항
    const line = (text, opt) => { ws.mergeCells(r, 1, r, 7); const c = ws.getCell(r, 1); c.value = txt(text); c.font = M(opt && opt.size || 10, opt && opt.bold); c.alignment = { vertical: 'middle', wrapText: true }; ws.getRow(r).height = 19; r++; };
    line(`4. 부서 및 담당자 :  ${m.person || ''}`, { size: 11, bold: true });
    r++;
    line('5. 성립전예산 집행 요건 확인', { size: 11, bold: true });
    const ben = m.fund === SUNG_BEN;
    SUNG_CHECKS.filter(([, , who]) => who === 'all' || (who === 'ben') === ben).forEach(([k, text]) => line(`   ${ck[k] ? '☑' : '☐'} ${text}`));
    r++;
    [
      '※ 성립전예산 편성내역은 같은 회계연도의 차기 추가경정예산에 반드시 반영(학교회계 규칙 제15조②)',
      '※ K-에듀파인 [예산관리] → [예산운영] → [성립전예산관리]에서 등록 후 결재',
      '※ 목적사업비·보조금·수익자부담경비 등 정산재원은 세입·세출액이 일치되도록 편성',
      '※ 근거: 학교회계 예산편성 기본지침 제1장-Ⅴ-5. 성립전예산',
    ].forEach((x) => line(x, { size: 9 }));
    ws.pageSetup.printArea = `A1:G${r - 1}`;
    return wb;
  }

  // ---------------------------------------------------------------- 이어서 하기
  // 내보낸 엑셀 안에 보이지 않는 시트(_이어하기)로 작업 내용을 함께 넣어 두고, 그 파일을 다시 넣으면 이어서 작업해요.
  const RESUME_SHEET = '_이어하기', RESUME_MAGIC = 'BUDGET-REQUEST-RESUME';
  function addResume(wb, mode, data) {
    const ws = wb.addWorksheet(RESUME_SHEET, { state: 'veryHidden' });
    const json = JSON.stringify(data);
    ws.getCell('A1').value = RESUME_MAGIC; ws.getCell('B1').value = 1; ws.getCell('C1').value = mode;
    for (let i = 0, r = 2; i < json.length; i += 30000, r++) ws.getCell(r, 1).value = json.slice(i, i + 30000);
  }
  function readResume(wb) {
    const ws = wb.getWorksheet(RESUME_SHEET);
    if (!ws || ws.getCell('A1').value !== RESUME_MAGIC) return null;
    const mode = ws.getCell('C1').value;
    if (mode !== 'chu' && mode !== 'bon' && mode !== 'sung') return null;
    let json = '';
    for (let r = 2; r <= ws.rowCount; r++) { const v = ws.getCell(r, 1).value; if (typeof v === 'string') json += v; }
    const data = JSON.parse(json);
    if (!data || !Array.isArray(data.rows) || data.rows.length > 5000) throw new Error('이어서 할 작업 내용이 손상됐어요.');
    return { mode, data };
  }

  // ---------------------------------------------------------------- 작년도 파일과 비교
  const TIMES_LIKE = /^(회|월|일|시간|차시|박)$/;
  // 이 프로그램이 쓰는 산출식(25,000원×2명×12월=600,000원)을 단가·인원·횟수로 다시 나눠요. 못 나누면 null.
  function parseFormula(s) {
    const t = String(s == null ? '' : s).replace(/\s/g, '');
    const m = t.match(/^([\d,]+)원((?:[×xX*]\d+[^\d×xX*=]*){0,5})=([\d,]+)원?$/);
    if (!m) return null;
    const price = toNum(m[1]);
    const f = [...m[2].matchAll(/[×xX*](\d+)([^\d×xX*=]*)/g)].map((x) => ({ n: Number(x[1]), u: x[2] }));
    const p = { price, people: '', peopleUnit: '명', times: '', timesUnit: '회' };
    if (f.length >= 3) { p.people = f[0].n; p.peopleUnit = f[0].u || '명'; p.times = f[f.length - 1].n; p.timesUnit = f[f.length - 1].u || '회'; p.extra = f.slice(1, -1).map((x) => ({ n: x.n, u: x.u })); }
    else if (f.length === 2) { p.people = f[0].n; p.peopleUnit = f[0].u || '명'; p.times = f[1].n; p.timesUnit = f[1].u || '회'; }
    else if (f.length === 1) { if (TIMES_LIKE.test(f[0].u)) { p.times = f[0].n; p.timesUnit = f[0].u; } else { p.people = f[0].n; p.peopleUnit = f[0].u || '명'; } }
    if (product(p) !== Math.round(toNum(m[3]))) return null;
    return p;
  }
  // 본예산 편성 요구서 모양의 표(이 프로그램으로 내보낸 것, 학교 서식으로 쓴 것)를 읽어요.
  function parseRequestSheet(rows) {
    const norm = (v) => String(v ?? '').replace(/\s/g, '');
    let h = -1;
    for (let r = 0; r < Math.min(rows.length, 30); r++) {
      const row = (rows[r] || []).map(norm);
      if (row.some((v) => /세부사업/.test(v)) && row.some((v) => /요구금액|요구액/.test(v))) { h = r; break; }
    }
    if (h < 0) throw new Error('본예산 편성 요구서의 제목 줄(세부사업명·요구금액)을 찾지 못했어요.');
    const head = (rows[h] || []).map(norm);
    const col = (re) => head.findIndex((v) => re.test(v));
    const C = { policy: col(/정책사업/), unit: col(/단위사업/), sub: col(/세부사업/), item: col(/세부항목/), cost: col(/원가통계|비목/),
      name: col(/산출내역/), formula: col(/산출식|산출기초/), amount: col(/요구금액|요구액/), owner: col(/담당자/) };
    const get = (row, k) => (C[k] >= 0 ? row[C[k]] : '');
    const items = []; const carry = {};
    for (let r = h + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const first = norm(row.find((v) => norm(v) !== ''));
      if (!first) continue;
      if (/^합계$|^총계$|^계$/.test(first)) continue;
      const it = {};
      for (const k of ['policy', 'unit', 'sub', 'item']) { const v = String(get(row, k) ?? '').trim(); it[k] = v || carry[k] || ''; if (v) carry[k] = v; }
      it.cost = String(get(row, 'cost') ?? '').trim(); it.name = String(get(row, 'name') ?? '').trim();
      if (!it.sub && !it.name) continue;
      it.formula = String(get(row, 'formula') ?? '').trim(); it.amount = Math.round(toNum(get(row, 'amount')));
      const p = parseFormula(it.formula); if (p) Object.assign(it, p);
      items.push(it);
    }
    if (!items.length) throw new Error('요구서에서 항목을 찾지 못했어요.');
    return items;
  }
  // 작년도 파일 → 비교용 항목. kind: 'req'(작년 본예산 요구서) / 'card'(작년 사업관리카드)
  function readLastYear(got) {
    if (got && got.resume) {
      if (got.resume.mode !== 'bon') throw new Error((got.resume.mode === 'sung' ? '성립전예산' : '추가경정예산') + ' 요구서예요. 작년 본예산 요구서나 작년 사업관리카드를 넣어 주세요.');
      const items = got.resume.data.rows.filter((r) => r.sub || r.name).map((r) => ({
        policy: r.policy || '', unit: r.unit || '', sub: r.sub || '', item: r.item || '', cost: r.cost || '', name: r.name || '',
        amount: Math.round(toNum(r.amount)), formula: bonFormula(r), price: toNum(r.price) || '', people: posInt(r.people) || '', peopleUnit: r.peopleUnit || '명', times: posInt(r.times) || '', timesUnit: r.timesUnit || '회', extra: extras(r),
      }));
      return { kind: 'req', items };
    }
    let cardErr;
    try { return { kind: 'card', items: parseCard(got).map((i) => ({ sub: i.sub, item: i.item, cost: i.cost, name: i.name, amount: Math.round(toNum(i.budget)), committed: i.committed })) }; } catch (e) { cardErr = e; }
    try { return { kind: 'req', items: parseRequestSheet(got) }; } catch (e) {
      throw new Error('작년 본예산 요구서나 작년 사업관리카드(예산)로 읽지 못했어요. 파일을 확인해 주세요.');
    }
  }
  const keyText = (v) => String(v == null ? '' : v).replace(/\s+/g, '');
  const itemKey = (r) => [r.sub, r.item, r.cost, r.name].map(keyText).join('|');
  const groupKey = (r) => [r.sub, r.item, r.cost].map(keyText).join('|');
  // 올해 줄과 작년 항목을 맞춰요. 1차: 세부사업·세부항목·비목·산출내역이 모두 같은 것.
  // 2차: 남은 것 중 세부사업·세부항목·비목이 같고 양쪽에 하나씩만 남은 것(산출내역 글자만 바뀐 경우).
  function compareYears(cur, last) {
    const match = new Array(cur.length).fill(-1); const used = new Array(last.length).fill(false);
    const pass = (keyFn, onlySingle) => {
      const pool = new Map();
      last.forEach((l, j) => { if (used[j]) return; const k = keyFn(l); if (!pool.has(k)) pool.set(k, []); pool.get(k).push(j); });
      const want = new Map();
      cur.forEach((r, i) => { if (match[i] >= 0) return; const k = keyFn(r); if (!want.has(k)) want.set(k, []); want.get(k).push(i); });
      for (const [k, is] of want) {
        const js = pool.get(k); if (!js) continue;
        if (onlySingle && (is.length !== 1 || js.length !== 1)) continue;
        is.forEach((i, n) => { if (n < js.length) { match[i] = js[n]; used[js[n]] = true; } });
      }
    };
    pass(itemKey, false); pass(groupKey, true);
    return { match, gone: last.map((_, j) => j).filter((j) => !used[j]) };
  }

  root.Core = { toNum, won, posInt, parseCard, basisText, product, solve, buildChu, buildBon, buildSung, sungTotals, sungNeed, SUNG_CHECKS, SUNG_BEN, addResume, readResume, chuBasis, bonFormula, txt,
    parseFormula, parseRequestSheet, readLastYear, compareYears, bonRecalc };
  if (typeof module !== 'undefined') module.exports = root.Core;
})(typeof window !== 'undefined' ? window : globalThis);
