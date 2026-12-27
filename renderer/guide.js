// © 2026 양쌤스튜디오 (https://yangssaem.com/) · 만든 곳 표시를 지우지 말아 주세요.
/* 활용 안내창: 처음 켤 때 한 번 뜨고, 위쪽 [가이드] 버튼으로 언제든 다시 봐요. 그림은 가짜 예시 자료로 만든 화면이에요. */
(function () {
  'use strict';
  const KEY = 'budget-guide-hidden';
  const PAGES = [
    { tab: '추경 요구서', img: 'guide/chu.png', title: '추가경정예산 요구서 만들기', items: [
      '<b>사업관리카드 넣기</b>: K-에듀파인에서 받은 사업관리카드(예산) 엑셀을 창에 끌어다 놓거나 [사업관리카드 불러오기]를 눌러요. 원인행위금액은 추경요구액(A)에, 예산현액은 기정예산액(B)에 들어가요.',
      '<b>머리 정보</b>: 제목, 부서명, 부서 및 담당자, 예산변경사유를 적어요. 내보낸 엑셀 위쪽에 그대로 들어가요.',
      '<b>체크</b>: 체크한 줄만 내보내요. 두 금액이 다른 줄은 처음부터 체크돼 있어요.',
      '<b>추경요구액(A)</b>: 그대로 두면 집행한 만큼만 남기고 감액돼요. 직접 고쳐도 되고, 아래 [집행액]·[기정액]으로 되돌릴 수 있어요.',
      '<b>증감</b>: [증감] 칸에 +나 -를 먼저 쓰고 금액을 적으면 추경요구액 = 기정예산액 ± 금액이 돼요. 산출기초 칸 옆 <b>고정</b>을 체크하면 그 칸은 그대로 두고 나머지가 맞춰져요.',
      '<b>산출기초</b>: 단가·인원·횟수를 적으면 추경요구액이 저절로 계산되고 "40,000원×4명×12회=1,920,000원"처럼 써져요. 이유만 쓸 때는 아래 칸에 "사업취소"처럼 적어요.',
      '<b>엑셀로 내보내기</b>: 추경예산요구서 서식 모양(같은 사업 칸 합치기, 합계 수식, 유의사항)으로 새 파일을 만들어요.',
    ] },
    { tab: '본예산 요구서', img: 'guide/bon.png', title: '본예산 편성 요구서 만들기', items: [
      '<b>머리 정보</b>: 제목, 사업담당자, 제출 기한을 적어요. 서식 위쪽 ** 안내 줄에 들어가요.',
      '<b>요구금액</b>: 처음에는 올해 예산현액이 들어가 있어요. 내년에 필요한 금액으로 고쳐요. 아래에 올해 예산·집행액이 작게 보여요.',
      '<b>산출식</b>: 인원·횟수(개수)를 넣으면 단가가 저절로 계산되고 산출식이 써져요. 단가를 직접 적으면 단가×인원×횟수가 요구금액이 돼요.',
      '<b>산출식 [＋]</b>: 단가·인원·횟수 말고 더 곱할 것(월·일·시간 등)이 있으면 산출식 끝 [＋]를 눌러 칸을 더해요(최대 3개). "25,000원×2명×12월×2회"처럼 인원과 횟수 사이에 들어가고, ✕로 빼요.',
      '<b>고정</b>: 요구금액·단가·인원·횟수 옆 작은 체크칸을 체크하면 그 칸은 고정돼요(노란 칸). 다른 칸을 고치면 체크하지 않은 칸만 자동으로 다시 계산돼요. 예) 요구금액과 단가를 고정하고 인원을 바꾸면 횟수가 계산돼요. 모두 고정했는데 산출식 결과가 요구금액과 다르면 주황 글씨로 알려 줘요.',
      '<b>주황 글씨</b>: 딱 나눠떨어지지 않으면 단가를 원 단위로 올리고 요구금액을 산출식 결과로 맞춘 거예요(산출식과 금액이 늘 같게).',
      '<b>줄 추가·삭제</b>: [＋]는 바로 아래에 같은 사업으로 줄을 더하고, [－]는 줄을 지워요. 표 맨 아래에 [빈 줄 추가]도 있어요. 여러 줄은 줄의 빈 곳이나 맨 앞 체크칸을 눌러 고르고(Shift: 사이 모두) [고른 줄 삭제]로 한꺼번에 지워요.',
      '<b>작년도 파일(선택)</b>: 카드 아래 칸에 작년 본예산 요구서 엑셀이나 작년 사업관리카드를 넣으면 작년 금액이 줄마다 보이고, 요구서라면 빈 칸에 작년 정책·단위사업과 인원·횟수가 채워져요. 올해에만 있는 줄은 초록 <b>새 항목</b>, 작년에만 있던 항목은 표 아래 회색 <b>작년에만</b> 목록에 모여요(내보내지 않고, [다시 넣기]로 되살려요). 옆 [참고사항]에 자세히 있어요.',
      '<b>엑셀로 내보내기</b>: 본예산 편성 요구서식 칸 순서대로 새 .xlsx 파일을 만들어요.',
    ] },
    { tab: '성립전 요구서', title: '성립전예산 편성 요구서 만들기', html: `
      <p>용도가 정해진 돈(목적사업비·보조금 등)이 추경 전에 내려와서 바로 써야 할 때 쓰는 요구서예요(학교회계 규칙 제15조, 기본지침 36·37쪽).</p>
      <ol>
        <li><b>받은 돈(세입)</b>: 교부 공문을 보고 재원 종류, 사업명, 교부액, 공문 번호·날짜, 집행(정산) 기한을 적어요.</li>
        <li><b>요건 확인</b>: 용도가 정해지고 전액이 교부된 돈(수익자부담경비는 운영위원회 사전 심의를 거친 것)인지 체크해요. 체크한 내용은 내보낸 파일에 함께 적혀요.</li>
        <li><b>쓸 곳(세출)</b>: 본예산과 같은 표예요. 단가·인원·횟수, <b>고정</b> 체크, 산출식 [＋]를 똑같이 써요. 사업관리카드를 넣으면 세부사업·세부항목·비목 이름을 골라 쓸 수 있어요(넣지 않아도 돼요).</li>
        <li><b>남은 금액이 0</b>이 되면(교부액 = 편성 합계) [엑셀로 내보내기]를 눌러요. 다르면 내보내지 않아요.</li>
        <li>내보낸 뒤 K-에듀파인 [예산관리] → [예산운영] → [성립전예산관리]에 등록하고 결재해요. 성립전 편성 내역은 <b>다음 추경에 꼭 반영</b>해요.</li>
      </ol>` },
    { tab: '이어서 하기·저장', title: '중간에 멈췄다가 이어서 하기', html: `
      <ol>
        <li>하던 작업은 이 PC에 <b>저절로 저장</b>돼요. 프로그램을 껐다 켜도 그대로 남아 있어요. 위쪽 오른편에 마지막 자동 저장 시각이 보여요.</li>
        <li>다른 PC에서 하거나 파일로 남겨 두고 싶으면 <b>[엑셀로 내보내기]</b>를 눌러요. 파일 이름 끝에 저장한 날짜와 시각(예: _20261214_1310)이 붙어요.</li>
        <li>나중에 그 엑셀을 다시 <b>끌어다 놓거나 [사업관리카드 불러오기]로 넣으면</b> 하던 작업이 그대로 열려요. 추경·본예산·성립전 중 무엇인지는 파일이 알아서 골라요.</li>
        <li>이어서 연 파일은 화면 위 초록 줄에 <b>"이 파일 마지막 저장"</b> 시각이 보여요. 여러 파일 중 어느 것이 최신인지 여기서 확인해요.</li>
        <li>이어서 하기 정보는 엑셀 안의 보이지 않는 시트에 들어 있어요. 엑셀에서 열어 고친 내용은 이어서 하기에 반영되지 않으니, 고칠 때는 이 프로그램에서 고쳐요.</li>
      </ol>
      <h4>저장과 개인정보</h4>
      <ul>
        <li>작업 내용은 이 PC의 사용자 폴더(%APPDATA%\\예산 요구서 작성 프로그램\\작업)에만 저장되고 인터넷으로 보내지 않아요.</li>
        <li>넣은 사업관리카드 원본은 읽기만 하고 바꾸지 않아요.</li>
        <li>인터넷은 <b>새 버전 확인</b>에만 써요. 깃허브 공개 저장소(budget-request-updates)에 최신 버전 번호를 묻고 설치 파일을 받을 뿐, 작업 내용·학교 정보는 보내지 않아요. 오른쪽 위 [업데이트 확인] 단추를 눌러 '켤 때 새 버전 확인하기'를 끌 수 있어요.</li>
        <li>[새로 시작]을 누르면 그 요구서의 작업 내용이 지워져요. 내보낸 엑셀에는 담당자 이름이 들어가니 학교 보관 규칙대로 관리해 주세요.</li>
      </ul>` },
  ];
  let page = 0;
  function html() {
    const p = PAGES[page];
    return `<div class="gmodal" role="dialog" aria-modal="true" aria-label="활용 안내">
      <div class="ghead"><h3>예산 요구서 작성 프로그램 활용 안내</h3><button class="gx" data-g="close" aria-label="닫기">✕</button></div>
      <div class="gtabs">${PAGES.map((x, i) => `<button data-g="tab" data-i="${i}" class="${i === page ? 'on' : ''}">${x.tab}</button>`).join('')}</div>
      <div class="gbody">
        <h4 class="gtitle">${p.title}</h4>
        ${p.img ? `<img src="${p.img}" alt="${p.title} 화면 (예시 자료)"><p class="gcap">그림은 예시 자료예요. 빨간 번호가 아래 설명 번호예요.</p><ol class="gnum">${p.items.map((t) => `<li>${t}</li>`).join('')}</ol>` : p.html}
      </div>
      <div class="gfoot"><label><input type="checkbox" data-g="hide" ${localStorage.getItem(KEY) ? 'checked' : ''}> 다음부터 처음에 띄우지 않기</label>
        <span class="sp"></span>
        <button class="btn" data-g="prev" ${page === 0 ? 'disabled' : ''}>이전</button>
        ${page < PAGES.length - 1 ? '<button class="btn primary" data-g="next">다음</button>' : '<button class="btn primary" data-g="close">시작하기</button>'}</div>
    </div>`;
  }
  function open(i) {
    page = i || 0;
    let bg = document.getElementById('guide');
    if (!bg) { bg = document.createElement('div'); bg.id = 'guide'; document.body.appendChild(bg); }
    bg.innerHTML = html(); bg.hidden = false;
    const f = bg.querySelector('[data-g=next],[data-g=close]'); if (f) f.focus();
  }
  function close() { const bg = document.getElementById('guide'); if (bg) bg.hidden = true; }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-g]');
    if (e.target.id === 'guide') return close();
    if (!b) return;
    const g = b.dataset.g;
    if (g === 'close') close();
    else if (g === 'tab') open(Number(b.dataset.i));
    else if (g === 'next') open(page + 1);
    else if (g === 'prev') open(page - 1);
  });
  document.addEventListener('change', (e) => {
    if (e.target.matches('[data-g=hide]')) { if (e.target.checked) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); }
  });
  document.addEventListener('keydown', (e) => { const bg = document.getElementById('guide'); if (e.key === 'Escape' && bg && !bg.hidden) close(); });
  window.Guide = { open, close, shouldShow: () => !localStorage.getItem(KEY) };
})();
