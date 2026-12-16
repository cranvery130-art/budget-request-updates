// © 2026 양쌤스튜디오 (https://yangssaem.com/) · 만든 곳 표시를 지우지 말아 주세요.
/* 새 버전 확인·업데이트 창. 켤 때 한 번 확인하고(끌 수 있어요), 오른쪽 위 [업데이트 확인] 단추로 언제든 확인해요. */
(function () {
  'use strict';
  const api = window.api;
  const KEY = 'budget-auto-update-off';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let last = null, busy = false, ready = false;

  function box() {
    let bg = document.getElementById('upd');
    if (!bg) { bg = document.createElement('div'); bg.id = 'upd'; bg.className = 'gbg'; document.body.appendChild(bg); }
    return bg;
  }
  function show(inner) {
    const bg = box();
    bg.innerHTML = `<div class="gmodal small" role="dialog" aria-modal="true" aria-label="업데이트">
      <div class="ghead"><h3>업데이트</h3><button class="gx" data-u="close" aria-label="닫기">✕</button></div>
      <div class="gbody">${inner}</div>
      <div class="gfoot"><label><input type="checkbox" data-u="auto" ${localStorage.getItem(KEY) ? '' : 'checked'}> 켤 때 새 버전 확인하기</label><span class="sp"></span><span id="updBtns"></span></div></div>`;
    bg.hidden = false;
  }
  function body(r) {
    if (!r) return '<p>확인하는 중이에요...</p>';
    if (!r.ok) return `<p>${esc(r.error)}</p><p class="muted">지금 버전: v${esc(r.current)}. 인터넷이 되는 곳에서 다시 확인해 주세요.</p>`;
    if (!r.hasUpdate) return `<p><b>지금이 최신 버전이에요.</b> (v${esc(r.current)})</p>${r.note ? `<p class="muted">${esc(r.note)}</p>` : ''}`;
    return `<p><b>새 버전 v${esc(r.latest)}</b>이 나왔어요. 지금 버전은 v${esc(r.current)}이에요.</p>
      ${r.notes ? `<div class="notes">${esc(r.notes)}</div>` : ''}
      ${r.portable
        ? '<p>바로실행판은 자동으로 바꿀 수 없어요. [내려받는 곳 열기]에서 새 파일을 받아 주세요.</p>'
        : '<p>받은 설치 파일은 <b>서명과 확인값이 맞을 때만</b> 설치해요. 설치 창 없이 뒤에서 바꿔 끼우고, 프로그램이 잠깐 닫혔다가 새 버전으로 저절로 다시 켜져요. 하던 작업은 그대로 남아요(설치 직전에 한 번 더 백업해요).</p>'}
      <div class="bar" hidden><div></div></div><p class="muted" id="updMsg"></p>`;
  }
  function buttons(r) {
    const el = document.getElementById('updBtns'); if (!el) return;
    if (r && r.ok && r.hasUpdate) {
      el.innerHTML = r.portable ? '<button class="btn primary" data-u="page">내려받는 곳 열기</button>'
        : ready ? '<button class="btn primary" data-u="install">설치 시작</button>' : '<button class="btn primary" data-u="get">지금 업데이트</button>';
    } else el.innerHTML = '<button class="btn" data-u="close">닫기</button>';
  }
  async function check(silent) {
    if (!api || !api.checkUpdate) return;
    if (!silent) { show(body(null)); }
    last = await api.checkUpdate();
    const badge = document.getElementById('updBadge');
    if (badge) { badge.hidden = !(last.ok && last.hasUpdate); badge.textContent = last.hasUpdate ? `새 버전 v${last.latest}` : ''; }
    if (!silent) { show(body(last)); buttons(last); }
  }
  async function get() {
    if (busy) return; busy = true;
    const bar = document.querySelector('#upd .bar'), msg = document.getElementById('updMsg');
    bar.hidden = false; document.getElementById('updBtns').innerHTML = '';
    api.onUpdateProgress((p) => { bar.firstElementChild.style.width = p.pct + '%'; msg.textContent = `받는 중 ${p.pct}%`; });
    try {
      await api.downloadUpdate();
      ready = true; msg.textContent = '받았고, 서명과 확인값이 맞아요. [설치 시작]을 누르면 프로그램이 잠깐 닫혔다가 새 버전으로 다시 켜져요(10초쯤).';
      buttons(last);
    } catch (e) {
      msg.textContent = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
      msg.className = 'down'; buttons({ ok: true, hasUpdate: false });
    } finally { busy = false; }
  }
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-u]');
    if (e.target.id === 'upd' && !busy) { box().hidden = true; return; }
    if (b && b.dataset.u === 'close' && !busy) box().hidden = true;
    else if (b && b.dataset.u === 'get') get();
    else if (b && b.dataset.u === 'page') api.openUpdatePage();
    else if (b && b.dataset.u === 'install') {
      const msg = document.getElementById('updMsg');
      try { await api.installUpdate(); msg.textContent = '새 버전으로 바꾸는 중이에요. 프로그램이 닫혔다가 곧 다시 켜져요.'; }
      catch (er) { msg.textContent = String(er.message || er); msg.className = 'down'; }
    }
    if (e.target.closest('#verBtn') || e.target.closest('#updBadge')) { ready = false; check(false); }
  });
  document.addEventListener('change', (e) => {
    if (e.target.matches('[data-u=auto]')) { if (e.target.checked) localStorage.removeItem(KEY); else localStorage.setItem(KEY, '1'); }
  });
  document.addEventListener('keydown', (e) => { const bg = document.getElementById('upd'); if (e.key === 'Escape' && bg && !bg.hidden && !busy) bg.hidden = true; });
  window.Updater = {
    start() {
      if (!api || !api.checkUpdate) { const v = document.getElementById('verBtn'); if (v) v.disabled = true; return; }
      if (!localStorage.getItem(KEY)) setTimeout(() => check(true).catch(() => {}), 2500);
    },
  };
})();
