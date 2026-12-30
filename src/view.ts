const icons = import.meta.glob<string>('../node_modules/lucide/icons/{activity,columns-2,download,flip-horizontal-2,focus,folder-open,gallery-horizontal-end,images,library,lock,maximize,person-standing,plus,rows-2,scan-line,settings-2,shield-check,sparkles,switch-camera,trash-2,video,video-off,x}.svg', { query: '?raw', import: 'default', eager: true })

export function icon(name: string, size = 18) {
  const svg = icons['../node_modules/lucide/icons/' + name + '.svg']
  return svg?.replace('<svg', '<svg aria-hidden="true"').replace('width="24"', 'width="' + size + '"').replace('height="24"', 'height="' + size + '"') || ''
}

const outline = `<svg class="pose-guide" aria-hidden="true" viewBox="0 0 240 255" fill="none">
  <defs><linearGradient id="scanwash" x1="120" y1="0" x2="120" y2="255" gradientUnits="userSpaceOnUse"><stop stop-color="#9ef2c3" stop-opacity="0"/><stop offset=".46" stop-color="#9ef2c3" stop-opacity=".065"/><stop offset="1" stop-color="#9ef2c3" stop-opacity="0"/></linearGradient></defs>
  <rect x="30" y="18" width="180" height="218" rx="22" fill="url(#scanwash)" stroke="#7ab397" stroke-opacity=".25" stroke-dasharray="4 7"/>
  <path d="M120 16v223M29 125h182" stroke="#82b99e" stroke-opacity=".19" stroke-dasharray="4 6"/>
  <path d="M51 18H42q-12 0-12 12v9m159-21h9q12 0 12 12v9M30 215v9q0 12 12 12h9m138 0h9q12 0 12-12v-9" stroke="#a9e7c7" stroke-opacity=".72" stroke-width="1.6" stroke-linecap="round"/>
  <path d="M120 73v12m-23 2 23-4 23 4 24 22 16 26m-86-48-25 22-15 26m40-48 6 54 17 4 17-4 6-54m-40 54-14 36-7 42m55-78 14 36 7 42m-55-78h34" stroke="#a2e4bf" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/>
  <circle cx="120" cy="60" r="14.4" stroke="#a2e4bf" stroke-width="1.6" opacity=".85"/>
  <g fill="#151f1b" stroke="#b6f7d0" stroke-width="1.5">
  <circle cx="97" cy="87" r="3.6"/><circle cx="143" cy="87" r="3.6"/><circle cx="72" cy="109" r="3.3"/><circle cx="167" cy="109" r="3.3"/><circle cx="57" cy="135" r="3.1"/><circle cx="183" cy="135" r="3.1"/><circle cx="103" cy="141" r="3.3"/><circle cx="137" cy="141" r="3.3"/><circle cx="89" cy="177" r="3.3"/><circle cx="151" cy="177" r="3.3"/><circle cx="82" cy="219" r="3.1"/><circle cx="158" cy="219" r="3.1"/>
  </g><circle cx="120" cy="125" r="2" fill="#a2e4bf"/>
</svg>`

export function markup(base: string) {
  return `
<header class="topbar">
  <div class="brand">
    <img src="${base}mark.svg" alt="" width="40" height="40">
    <div><h1>Pose<span> Twin</span></h1><p>실시간 포즈 매칭 스튜디오</p></div>
  </div>
  <div class="global-actions">
    <button id="orientation" class="button subtle header-button" type="button" aria-label="상하 전환" title="상하 전환" aria-pressed="false">${icon('rows-2')}<span>상하 전환</span></button>
    <button id="settings-open" class="button subtle icon-only" type="button" aria-label="설정" title="설정">${icon('settings-2', 19)}</button>
    <button id="library-open" class="button subtle icon-only library-action" type="button" aria-label="사진 관리" title="사진 관리">${icon('library', 18)}</button>
    <button id="add-photos" class="button mint header-button" type="button" title="사진 추가">${icon('plus', 19)}<span>사진 추가</span></button>
  </div>
</header>
<main class="split" id="split">
  <section class="panel camera-panel" aria-labelledby="camera-title">
    <div class="section-header">
      <div><p class="eyebrow"><span class="section-glyph">${icon('video', 13)}</span> LIVE FEED</p><h2 id="camera-title">내 카메라</h2></div>
      <span id="camera-state" class="chip"><i class="dot"></i><span>대기 중</span></span>
    </div>
    <div class="stage camera-stage" id="camera-stage">
      <video id="camera" autoplay playsinline muted hidden></video>
      <canvas id="camera-overlay" class="overlay" aria-hidden="true"></canvas>
      <div class="camera-corners" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
      <div class="view-code" aria-hidden="true"><i></i> CAMERA</div>
      <div id="camera-placeholder" class="camera-placeholder">
        ${outline}
        <div class="empty-copy">
          <h3 id="placeholder-title">카메라를 시작하세요</h3>
          <p id="placeholder-text">포즈를 취하고 잠시 멈추면 가장 닮은 사진을 찾아요.</p>
        </div>
        <button id="camera-start" class="button mint start-button" type="button">${icon('video', 18)}<span>카메라 켜기</span></button>
      </div>
      <div id="camera-banner" class="camera-banner" role="status" hidden></div>
      <div id="hold-meter" class="hold-meter" hidden>
        <svg viewBox="0 0 28 28" aria-hidden="true"><circle class="ring-track" cx="14" cy="14" r="11"/><circle id="hold-ring" cx="14" cy="14" r="11" pathLength="100"/></svg>
        <span>잠시 정지하면 자동 검색</span>
      </div>
      <div id="upper-mode" class="mode-chip" hidden>상반신 비교</div>
    </div>
    <div class="panel-bottom camera-bottom">
      <div class="tools-row">
        <div class="button-group" aria-label="카메라 도구">
          <button id="mirror" type="button" class="button tool-button" title="좌우 반전" aria-label="좌우 반전" aria-pressed="true">${icon('flip-horizontal-2', 17)}<span>반전</span></button>
          <button id="skeleton" type="button" class="button tool-button" title="내 스켈레톤" aria-label="내 스켈레톤" aria-pressed="true">${icon('person-standing', 18)}<span>스켈레톤</span></button>
          <button id="switch-camera" type="button" class="button tool-button icon-only" title="전후면 전환" aria-label="전후면 전환">${icon('switch-camera', 17)}</button>
          <button id="fullscreen" type="button" class="button tool-button icon-only" title="카메라 전체화면" aria-label="카메라 전체화면">${icon('maximize', 16)}</button>
          <button id="camera-stop" type="button" class="button tool-button icon-only" title="카메라 끄기" aria-label="카메라 끄기" hidden>${icon('video-off', 17)}</button>
        </div>
        <button id="manual-search" class="button find-button" type="button" disabled>${icon('scan-line', 18)}<span>지금 찾기</span></button>
      </div>
      <div class="note-card camera-note">
        <span class="note-icon">${icon('focus', 19)}</span>
        <div><p id="tracking-title">자동 정지 감지</p><p id="tracking-text">포즈를 0.75초 동안 유지하면 자동으로 검색합니다.</p></div>
        <span id="hold-label" class="duration">0.75 s</span>
      </div>
    </div>
  </section>

  <section class="panel match-panel" aria-labelledby="match-title">
    <div class="section-header">
      <div><p class="eyebrow"><span class="section-glyph">${icon('scan-line', 14)}</span> POSE MATCH</p><h2 id="match-title">매칭 결과</h2></div>
      <span id="index-count" class="chip index-chip">${icon('images', 14)}<span>불러오는 중</span></span>
    </div>
    <div id="match-stage" class="stage match-stage">
      <div id="reference-surface" class="reference-surface">
        <img id="match-image" alt="" hidden>
        <canvas id="match-overlay" class="overlay" aria-hidden="true"></canvas>
        <p id="no-reference" class="no-reference">포즈를 불러오는 중이에요.</p>
      </div>
      <div class="match-top">
        <span id="match-type" class="photo-label"><i></i><span>기본 레퍼런스</span></span>
        <button type="button" id="reference-skeleton" class="photo-button" aria-pressed="false" aria-label="관절 겹쳐 보기" title="관절 겹쳐 보기">${icon('person-standing', 18)}</button>
      </div>
      <div id="match-caption" class="stage-caption" hidden>
        <div class="caption-text"><h3 id="reference-name"></h3><p id="reference-meta"><span></span><a id="reference-credit" target="_blank" rel="noopener noreferrer" hidden></a></p></div>
        <div id="reference-score" class="score" aria-label="일치율" hidden></div>
      </div>
    </div>
    <div class="panel-bottom match-bottom">
      <div class="tools-row candidates-head">
        <p id="candidates-title" class="candidate-title">${icon('gallery-horizontal-end', 18)}<span>포즈 후보</span><small>TOP 5</small></p>
        <button id="export" type="button" class="button export-button" disabled title="50:50 PNG 저장">${icon('download', 17)}<span>결과 저장</span></button>
      </div>
      <div class="candidates" id="candidates" aria-label="포즈 후보 최대 5개"></div>
      <p id="hint" class="hint" role="status">${icon('sparkles', 15)}<span>카메라를 켜면 자세 차이 힌트를 볼 수 있어요.</span></p>
    </div>
  </section>
</main>
<footer class="footer">
  <div class="footer-item footer-privacy">${icon('shield-check', 15)}<span>온디바이스 처리</span></div>
  <p id="provider-status">내 사진/기본 DB에서 검색 중 · 외부 검색은 API 키 연결 시 활성화</p>
</footer>
<input id="photo-input" type="file" accept="image/*" multiple hidden>
<input id="folder-input" type="file" webkitdirectory multiple hidden>
<div id="drop-cover" class="drop-cover" hidden><div>${icon('images', 36)}<strong>사진을 여기에 놓으세요</strong><span>기기의 라이브러리에 추가됩니다.</span></div></div>
<div id="toast" class="toast" role="status" hidden></div>

<dialog id="settings" class="dialog">
  <form method="dialog" class="dialog-header"><h2>설정</h2><button class="button icon-only subtle" aria-label="닫기">${icon('x')}</button></form>
  <div class="dialog-body">
    <div class="settings-block">
      <h3>정지 감지</h3>
      <label class="range-label" for="hold-ms">유지 시간 <output id="hold-output"></output></label>
      <input type="range" id="hold-ms" min="400" max="1500" step="25" value="750">
      <label class="range-label" for="sensitivity">정지 민감도 <output id="sensitivity-output"></output></label>
      <input type="range" id="sensitivity" min="1" max="10" step="1" value="5">
    </div>
    <div class="settings-block">
      <h3>비교에 반영</h3>
      <label class="check-label"><input type="checkbox" id="face-weight" checked> 얼굴 기울기</label>
      <label class="check-label"><input type="checkbox" id="hand-weight"> 손 방향 <small>추가 모델 사용</small></label>
    </div>
    <div class="settings-block">
      <h3>외부 후보 검색</h3>
      <p class="field-help">입력한 검색어로 외부 사진을 찾습니다. 연결 정보는 이 탭에서 유지됩니다.</p>
      <label class="field-label" for="provider">검색 제공자</label>
      <select id="provider"><option value="off">사용 안 함</option><option value="pexels">Pexels</option><option value="unsplash">Unsplash</option><option value="proxy">맞춤 프록시</option></select>
      <div id="provider-fields" hidden>
        <label id="provider-secret-label" class="field-label" for="provider-secret">API 키</label>
        <input id="provider-secret" type="password" autocomplete="off" spellcheck="false" placeholder="API 키를 입력하세요">
        <label class="field-label" for="provider-query">검색어</label>
        <input id="provider-query" type="text" value="full body fitness pose" maxlength="120">
      </div>
      <button id="connect-provider" class="button subtle" type="button">연결 적용</button>
      <p class="field-help" id="provider-feedback" role="status">내 사진과 기본 라이브러리가 연결되어 있어요.</p>
    </div>
  </div>
</dialog>

<dialog id="library" class="dialog">
  <form method="dialog" class="dialog-header"><h2>사진 관리</h2><button class="button icon-only subtle" aria-label="닫기">${icon('x')}</button></form>
  <div class="dialog-body">
    <div class="library-actions">
      <button id="library-photos" class="button mint" type="button">${icon('plus', 17)} 사진 추가</button>
      <button id="add-folder" class="button subtle" type="button">${icon('folder-open', 17)} 폴더 선택</button>
    </div>
    <p class="field-help">사진이나 폴더를 여러 개 끌어 놓을 수 있어요. 추가한 사진은 이 브라우저에 저장됩니다.</p>
    <p class="field-help" id="library-status" role="status"></p>
    <ul class="photo-list" id="photo-list"></ul>
    <button id="clear-photos" class="button danger" type="button" disabled>내 사진 전체 삭제</button>
  </div>
</dialog>
<dialog id="confirm-clear" class="dialog compact-dialog">
  <form method="dialog" class="dialog-body">
    <h2>내 사진을 모두 삭제할까요?</h2>
    <p class="field-help">이 브라우저에 추가한 사진 목록과 포즈 데이터가 삭제됩니다.</p>
    <div class="library-actions"><button value="cancel" class="button subtle">취소</button><button value="clear" class="button danger">전체 삭제</button></div>
  </form>
</dialog>`
}
