// © 2026 양쌤스튜디오 (https://yangssaem.com/) · 만든 곳 표시를 지우지 말아 주세요.
/* 옛 엑셀(.xls, BIFF8) 읽기: K-에듀파인에서 내려받은 사업관리카드처럼 .xls 파일의 첫 시트 글자·숫자만 읽어요.
   외부 라이브러리 없이 읽기만 해요(수식 실행·매크로 실행 없음). 결과는 rows[r][c] 2차원 배열이에요. */
(function (root) {
  'use strict';
  const ENDOFCHAIN = 0xFFFFFFFE, FREESECT = 0xFFFFFFFF;
  const MAX_CELLS = 200000;

  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 16777216; }
  function f64(b, o) { return new DataView(b.buffer, b.byteOffset + o, 8).getFloat64(0, true); }

  // ---------------------------------------------------------------- 복합 문서(CFB) 안에서 Workbook 스트림 꺼내기
  function cfbStream(buf, wanted) {
    const sig = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
    for (let i = 0; i < 8; i++) if (buf[i] !== sig[i]) throw new Error('엑셀 97-2003(.xls) 파일 모양이 아니에요.');
    const secShift = u16(buf, 30), miniShift = u16(buf, 32);
    if (secShift !== 9 && secShift !== 12) throw new Error('지원하지 않는 .xls 구조예요.');
    const SS = 1 << secShift, MS = 1 << miniShift;
    const nFat = u32(buf, 44), dirStart = u32(buf, 48), miniCut = u32(buf, 56);
    const miniFatStart = u32(buf, 60), nMiniFat = u32(buf, 64);
    let difStart = u32(buf, 68), nDif = u32(buf, 72);
    const secOff = (s) => (s + 1) * SS;
    const fatSecs = [];
    for (let i = 0; i < 109 && fatSecs.length < nFat; i++) fatSecs.push(u32(buf, 76 + i * 4));
    let guard = 0;
    while (nDif-- > 0 && difStart !== ENDOFCHAIN && difStart !== FREESECT && guard++ < 10000) {
      const o = secOff(difStart);
      for (let i = 0; i < SS / 4 - 1 && fatSecs.length < nFat; i++) fatSecs.push(u32(buf, o + i * 4));
      difStart = u32(buf, o + SS - 4);
    }
    const fat = [];
    for (const s of fatSecs) { const o = secOff(s); for (let i = 0; i < SS / 4; i++) fat.push(u32(buf, o + i * 4)); }
    function chain(start, table) {
      const out = []; let s = start; const seen = new Set();
      while (s !== ENDOFCHAIN && s !== FREESECT && s < table.length) {
        if (seen.has(s)) throw new Error('.xls 파일이 손상됐어요(순환).');
        seen.add(s); out.push(s); s = table[s];
      }
      return out;
    }
    function readChain(start, size) {
      const secs = chain(start, fat); const out = new Uint8Array(secs.length * SS);
      secs.forEach((s, i) => out.set(buf.subarray(secOff(s), secOff(s) + SS), i * SS));
      return size == null ? out : out.subarray(0, size);
    }
    const dir = readChain(dirStart);
    const entries = [];
    for (let o = 0; o + 128 <= dir.length; o += 128) {
      const nl = u16(dir, o + 64); let name = '';
      for (let i = 0; i < Math.max(0, nl - 2); i += 2) name += String.fromCharCode(u16(dir, o + i));
      entries.push({ name, type: dir[o + 66], start: u32(dir, o + 116), size: u32(dir, o + 120) });
    }
    const rootE = entries[0];
    const ent = entries.find((e) => e.type === 2 && wanted.includes(e.name));
    if (!ent) throw new Error('엑셀 통합 문서 내용을 찾지 못했어요.');
    if (ent.size >= miniCut) return readChain(ent.start, ent.size);
    // 작은 스트림은 미니 스트림 안에 있어요
    const miniFat = [];
    const mf = readChain(miniFatStart);
    for (let i = 0; i < Math.min(mf.length / 4, nMiniFat * SS / 4); i++) miniFat.push(u32(mf, i * 4));
    const ministream = readChain(rootE.start, rootE.size);
    const secs = chain(ent.start, miniFat); const out = new Uint8Array(secs.length * MS);
    secs.forEach((s, i) => out.set(ministream.subarray(s * MS, s * MS + MS), i * MS));
    return out.subarray(0, ent.size);
  }

  // ---------------------------------------------------------------- BIFF8 레코드 읽기
  function rkValue(rk) {
    let v;
    if (rk & 2) { v = rk >> 2; } else {
      const b = new Uint8Array(8); const dv = new DataView(b.buffer);
      dv.setUint32(4, rk & 0xFFFFFFFC, true); v = dv.getFloat64(0, true);
    }
    return (rk & 1) ? v / 100 : v;
  }

  function readBiff(wb) {
    const recs = [];
    let o = 0;
    while (o + 4 <= wb.length) {
      const id = u16(wb, o), len = u16(wb, o + 2);
      recs.push({ id, data: wb.subarray(o + 4, o + 4 + len) });
      o += 4 + len;
    }
    return recs;
  }

  // SST(공유 문자열)는 CONTINUE 레코드로 나뉘어 있어서 조각을 이어 읽어요
  function parseSST(parts) {
    let pi = 0, p = parts[0], o = 8;
    const total = u32(p, 4);
    const out = [];
    function need(n) { if (o + n > p.length) { pi++; p = parts[pi]; o = 0; if (!p) throw new Error('SST'); } }
    for (let k = 0; k < total; k++) {
      if (o >= p.length) { pi++; p = parts[pi]; o = 0; if (!p) break; }
      need(3);
      const cch = u16(p, o); let flags = p[o + 2]; o += 3;
      let rt = 0, sz = 0;
      if (flags & 8) { need(2); rt = u16(p, o); o += 2; }
      if (flags & 4) { need(4); sz = u32(p, o); o += 4; }
      let s = '', left = cch;
      while (left > 0) {
        if (o >= p.length) { pi++; p = parts[pi]; o = 0; if (!p) break; flags = p[o]; o += 1; }
        const wide = flags & 1;
        const avail = Math.floor((p.length - o) / (wide ? 2 : 1));
        const take = Math.min(left, avail);
        for (let i = 0; i < take; i++) s += String.fromCharCode(wide ? u16(p, o + i * 2) : p[o + i]);
        o += take * (wide ? 2 : 1); left -= take;
      }
      out.push(s);
      // 서식 런·확장 정보 건너뛰기(조각 경계를 넘을 수 있어요)
      let skip = rt * 4 + sz;
      while (skip > 0) {
        if (o >= p.length) { pi++; p = parts[pi]; o = 0; if (!p) break; }
        const t = Math.min(skip, p.length - o); o += t; skip -= t;
      }
    }
    return out;
  }

  function readXls(input) {
    const buf = input instanceof Uint8Array ? input : new Uint8Array(input);
    const wb = cfbStream(buf, ['Workbook', 'Book']);
    const recs = readBiff(wb);
    if (recs.some((r) => r.id === 0x002F)) throw new Error('암호가 걸린 엑셀 파일은 읽을 수 없어요. 암호를 푼 뒤 다시 넣어 주세요.');
    const sheets = []; let sst = [];
    for (let i = 0; i < recs.length; i++) {
      const r = recs[i];
      if (r.id === 0x0085) {
        const pos = u32(r.data, 0), type = r.data[5], cch = r.data[6], wide = r.data[7] & 1;
        let name = ''; for (let k = 0; k < cch; k++) name += String.fromCharCode(wide ? u16(r.data, 8 + k * 2) : r.data[8 + k]);
        sheets.push({ pos, type, name });
      } else if (r.id === 0x00FC) {
        const parts = [r.data]; let j = i + 1;
        while (j < recs.length && recs[j].id === 0x003C) parts.push(recs[j++].data);
        sst = parseSST(parts);
      }
    }
    const ws = sheets.find((s) => s.type === 0);
    if (!ws) throw new Error('워크시트를 찾지 못했어요.');
    // 시트 시작 위치(BOF)부터 EOF까지 셀을 모아요
    let o = 0, start = -1;
    for (let i = 0; i < recs.length; i++) { if (o === ws.pos) { start = i; break; } o += 4 + recs[i].data.length; }
    if (start < 0) throw new Error('시트 위치가 맞지 않아요.');
    const rows = []; let count = 0; let pendingFormula = null;
    const put = (r, c, v) => {
      if (++count > MAX_CELLS) throw new Error('칸이 너무 많아요(20만 칸까지).');
      (rows[r] || (rows[r] = []))[c] = v;
    };
    for (let i = start + 1; i < recs.length; i++) {
      const { id, data: d } = recs[i];
      if (id === 0x000A) break;
      if (id === 0x00FD) put(u16(d, 0), u16(d, 2), sst[u32(d, 6)] ?? '');
      else if (id === 0x0203) put(u16(d, 0), u16(d, 2), f64(d, 6));
      else if (id === 0x027E) put(u16(d, 0), u16(d, 2), rkValue(u32(d, 6)));
      else if (id === 0x00BD) {
        const r = u16(d, 0), c0 = u16(d, 2), n = (d.length - 6) / 6;
        for (let k = 0; k < n; k++) put(r, c0 + k, rkValue(u32(d, 4 + k * 6 + 2)));
      } else if (id === 0x0204) {
        const cch = u16(d, 6), wide = d[8] & 1; let s = '';
        for (let k = 0; k < cch; k++) s += String.fromCharCode(wide ? u16(d, 9 + k * 2) : d[9 + k]);
        put(u16(d, 0), u16(d, 2), s);
      } else if (id === 0x0006) {
        // 수식은 실행하지 않고 저장된 결과값만 써요
        const r = u16(d, 0), c = u16(d, 2);
        if (u16(d, 12) === 0xFFFF) { if (d[6] === 0) pendingFormula = { r, c }; }
        else put(r, c, f64(d, 6));
      } else if (id === 0x0207 && pendingFormula) {
        const cch = u16(d, 0), wide = d[2] & 1; let s = '';
        for (let k = 0; k < cch; k++) s += String.fromCharCode(wide ? u16(d, 3 + k * 2) : d[3 + k]);
        put(pendingFormula.r, pendingFormula.c, s); pendingFormula = null;
      }
    }
    for (let r = 0; r < rows.length; r++) if (!rows[r]) rows[r] = [];
    return { sheetName: ws.name, rows };
  }

  root.XlsRead = { readXls };
  if (typeof module !== 'undefined') module.exports = root.XlsRead;
})(typeof window !== 'undefined' ? window : globalThis);
