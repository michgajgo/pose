const icons = import.meta.glob<string>('../node_modules/lucide/icons/{ellipsis,download,flip-horizontal-2,folder-open,images,maximize,plus,rotate-ccw,scan-line,switch-camera,trash-2,video,video-off,x}.svg', { query: '?raw', import: 'default', eager: true })

export function icon(name: string, size = 18) {
  const svg = icons['../node_modules/lucide/icons/' + name + '.svg']
  return svg?.replace('<svg', '<svg aria-hidden="true"').replace('width="24"', 'width="' + size + '"').replace('height="24"', 'height="' + size + '"') || ''
}

export function markup() {
  return `
<main class="split" id="split">
  <section class="panel" id="camera-stage" aria-label="내 카메라">
    <video id="camera" autoplay playsinline muted hidden></video>
    <div id="camera-placeholder">
      <button id="camera-start" class="button primary">${icon('video', 21)}<span>카메라 켜기</span></button>
      <p id="placeholder-text" role="status"></p>
    </div>
    <p id="camera-banner" role="status" hidden></p>
  </section>
  <section class="panel" id="reference-surface" aria-label="매칭 사진">
    <button id="photo-pin" aria-label="사진 고정" aria-pressed="false" hidden>
      <img id="match-image" alt="" draggable="false" hidden>
      <span hidden>고정됨 · 눌러서 해제</span>
    </button>
    <p id="no-reference" hidden></p>
    <output id="position-detail" aria-label="인물 중심 위치" hidden></output>
    <a id="reference-credit" rel="noopener noreferrer" target="_blank" hidden></a>
  </section>
</main>
<nav aria-label="매칭 모드">
  <div class="modes">
    <button id="pose-mode" aria-pressed="true">자세</button>
    <button id="hand-mode" aria-pressed="false">손 위치</button>
  </div>
  <button id="settings-open" aria-label="더보기" title="더보기">${icon('ellipsis',21)}</button>
</nav>
<input id="photo-input" type="file" accept="image/*" multiple hidden>
<input id="folder-input" type="file" webkitdirectory multiple hidden>
<div id="drop-cover" class="drop-cover" hidden><div>${icon('images', 36)}<strong>사진을 여기에 놓으세요</strong><span>기기의 라이브러리에 추가됩니다.</span></div></div>
<div id="toast" class="toast" role="status" hidden></div>

<dialog id="settings" class="dialog">
  <form method="dialog" class="dialog-header"><h2>더보기</h2><button class="button icon-only subtle" aria-label="닫기">${icon('x')}</button></form>
  <div class="dialog-body">
    <div class="settings-block">
      <div class="controls">
        <button id="switch-camera" class="button">${icon('switch-camera')} 전후면 전환</button>
        <button id="mirror" class="button" aria-pressed="true">${icon('flip-horizontal-2')} 좌우 반전</button>
        <button id="fullscreen" class="button">${icon('maximize')} 전체화면</button>
        <button id="camera-stop" class="button" hidden>${icon('video-off')} 카메라 끄기</button>
        <button id="library-open" class="button">${icon('images')} 사진 관리</button>
        <button id="export" class="button" disabled>${icon('download')} 결과 저장</button>
        <button id="manual-search" class="button" disabled><span>지금 찾기</span></button>
      </div>
      <p class="field-help">오른쪽 사진을 누르면 자세를 바꿔도 사진이 고정돼요. 다시 누르면 자동 검색이 켜져요.</p>
      <h3 id="index-count"></h3>
      <div id="candidates"></div>
      <p id="hint" class="field-help"><span></span></p>
      <p id="source-info" class="field-help"></p>
      <a id="license" hidden target="_blank" rel="noopener noreferrer">라이선스</a>
    </div>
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
    </div>
    <div class="settings-block">
      <h3>외부 후보 검색</h3>
      <p class="field-help">영상과 손끝 좌표는 기기에서 처리해요. 외부 검색을 켜면 검색어와 접속 IP가 외부 서비스에 전달돼요.</p>
      <label class="field-label" for="provider">검색 제공자</label>
      <select id="provider"><option value="commons">Wikimedia Commons</option><option value="off">내 사진과 기본 사진만</option><option value="google">Google 이미지 검색 (개인 서버 연결)</option><option value="pexels">Pexels</option><option value="unsplash">Unsplash</option><option value="proxy">맞춤 프록시</option></select>
      <div id="provider-fields" hidden>
        <label id="provider-secret-label" class="field-label" for="provider-secret">API 키</label>
        <input id="provider-secret" type="password" autocomplete="off" spellcheck="false" placeholder="API 키를 입력하세요">
        <div id="google-fields" hidden>
          <label class="field-label" for="proxy-token">개인 서버 접속 토큰</label>
          <input type="password" id="proxy-token" autocomplete="off">
          <p class="field-help">Google 키는 서버에 보관하세요. <a target="_blank" rel="noopener noreferrer" href="https://github.com/michgajgo/pose/blob/main/README.md#google-proxy">연결 방법</a></p>
        </div>
        <label class="field-label" for="provider-query">추가 검색어 (선택)</label>
        <input id="provider-query" type="text" placeholder="예: dance" maxlength="120">
      </div>
      <button id="connect-provider" class="button subtle" type="button">연결 적용</button>
      <p class="field-help" id="provider-feedback" role="status">자세가 정해지면 공개 사진도 함께 검색해요.</p>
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
