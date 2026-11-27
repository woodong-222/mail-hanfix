// storage 상태를 읽어 토글/로그를 렌더
var STORAGE_KEY = 'mail-hanfix';
var ENABLED_KEY = 'mail-hanfix-enabled';

// 날짜 기준으로 일일 로그를 리셋
function getToday() {
  var now = new Date();
  var month = String(now.getMonth() + 1).padStart(2, '0');
  var day = String(now.getDate()).padStart(2, '0');
  return now.getFullYear() + '-' + month + '-' + day;
}

// storage에서 상태 로드 + 날짜 변경 시 초기화
async function loadState() {
  var result = await chrome.storage.local.get([STORAGE_KEY, ENABLED_KEY]);
  var state = result[STORAGE_KEY] || { enabled: true, today: getToday(), count: 0, log: [] };
  if (typeof result[ENABLED_KEY] === 'boolean') {
    state.enabled = result[ENABLED_KEY];
  }

  if (state.today !== getToday()) {
    state.today = getToday();
    state.count = 0;
    state.log = [];
  }
  return state; 
}

// 토글 + 최근 변환 리스트
function render(state) {
  document.getElementById('toggle').checked = state.enabled;

  var list = document.getElementById('log-list');
  var empty = document.getElementById('log-empty');

  list.innerHTML = '';

  if (!state.log || state.log.length === 0) {
    empty.style.display = 'block';
    return;
  }

  empty.style.display = 'none';

  // 최신 20개만 노출 (역순)
  var items = state.log.slice().reverse().slice(0, 20);
  items.forEach(function (entry) {
    var li = document.createElement('li');

    var time = document.createElement('span');
    time.className = 'log-time';
    time.textContent = entry.time || '';

    var site = document.createElement('span');
    site.className = 'log-site';
    site.textContent = (entry.kind === 'download' ? '[다운로드]' : '[업로드]') + (entry.site ? ' ' + entry.site : '');

    var orig = document.createElement('span');
    orig.className = 'log-original';
    orig.textContent = formatOriginal(entry.original);

    var arrow = document.createElement('span');
    arrow.className = 'log-arrow';
    arrow.textContent = '→';

    var norm = document.createElement('span');
    norm.className = 'log-normalized';
    norm.textContent = entry.normalized;

    li.appendChild(time);
    li.appendChild(site);
    li.appendChild(orig);
    li.appendChild(arrow);
    li.appendChild(norm);
    list.appendChild(li);
  });
}

// 원본 파일명 표시용 (NFD 분리 상태면 보기 좋게 공백 삽입) ex) ㅎㅏㄴ -> 한
function formatOriginal(value) {
  if (typeof value !== 'string') return '';
  if (value === value.normalize('NFC')) return value;
  return value.replace(/([\u1100-\u11FF\u3130-\u318F\uA960-\uA97F\uD7B0-\uD7FF])(?=[\u1100-\u11FF\u3130-\u318F\uA960-\uA97F\uD7B0-\uD7FF])/g, '$1 ');
}

// 팝업이 열릴 때마다 상태를 읽고 렌더
document.addEventListener('DOMContentLoaded', async function () {
  var homeView = document.getElementById('home-view');
  var guideView = document.getElementById('guide-view');
  var openGuide = document.getElementById('open-guide');
  var closeGuide = document.getElementById('close-guide');
  var contactEmail = document.getElementById('contact-email');
  var copyStatus = document.getElementById('copy-status');

  openGuide.addEventListener('click', function () {
    copyStatus.textContent = '';
    homeView.hidden = true;
    guideView.hidden = false;
    openGuide.hidden = true;
    closeGuide.hidden = false;
    closeGuide.focus();
  });

  closeGuide.addEventListener('click', function () {
    guideView.hidden = true;
    homeView.hidden = false;
    closeGuide.hidden = true;
    openGuide.hidden = false;
    openGuide.focus();
  });

  document.getElementById('copy-email').addEventListener('click', async function () {
    copyStatus.textContent = '';
    try {
      await navigator.clipboard.writeText(contactEmail.textContent.trim());
    } catch (_) {
      copyStatus.textContent = '주소를 직접 선택해 복사해 주세요.';
    }
  });

  var state = await loadState();
  render(state);

  // 토글 변경 → storage 저장 → bridge.js가 변경 감지 후 content.js로 전달
  document.getElementById('toggle').addEventListener('change', async function (e) {
    var toggle = e.target;
    toggle.disabled = true;
    try {
      var result = await chrome.runtime.sendMessage({
        action: 'set-enabled',
        enabled: toggle.checked
      });
      if (!result || !result.ok) {
        throw new Error(result && result.error ? result.error : '설정 적용에 실패했습니다.');
      }
    } catch (error) {
      var state = await loadState();
      toggle.checked = state.enabled;
      window.alert('Mail HanFix 설정을 적용하지 못했습니다. 다시 시도해 주세요.');
      console.error(error);
    } finally {
      toggle.disabled = false;
    }
  });
});
