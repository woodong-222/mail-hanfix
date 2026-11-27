// 서비스 워커: 변환 로그/카운트 상태 저장
importScripts('normalize.js');

var STORAGE_KEY = 'mail-hanfix';
var ENABLED_KEY = 'mail-hanfix-enabled';
var CONTENT_SCRIPT_IDS = ['mail-hanfix-main', 'mail-hanfix-bridge'];
var contentScriptSync = Promise.resolve();
var logWrite = Promise.resolve();

function getContentScripts() {
  var common = {
    matches: ['<all_urls>'],
    runAt: 'document_start',
    allFrames: true,
    matchOriginAsFallback: true,
    persistAcrossSessions: true
  };

  return [
    Object.assign({}, common, {
      id: CONTENT_SCRIPT_IDS[0],
      js: ['normalize.js', 'content.js'],
      world: 'MAIN'
    }),
    Object.assign({}, common, {
      id: CONTENT_SCRIPT_IDS[1],
      js: ['bridge.js'],
      world: 'ISOLATED'
    })
  ];
}

async function applyContentScripts(enabled) {
  var registered = await chrome.scripting.getRegisteredContentScripts({ ids: CONTENT_SCRIPT_IDS });

  if (!enabled) {
    if (registered.length > 0) {
      await chrome.scripting.unregisterContentScripts({ ids: CONTENT_SCRIPT_IDS });
    }
    return;
  }

  var required = getContentScripts();
  var registrationMatches = required.every(function (script) {
    return registered.some(function (entry) {
      return entry.id === script.id && entry.js.join(',') === script.js.join(',');
    });
  });
  if (!registrationMatches) {
    if (registered.length > 0) {
      await chrome.scripting.unregisterContentScripts({ ids: CONTENT_SCRIPT_IDS });
    }
    await chrome.scripting.registerContentScripts(required);
  }
}

async function syncContentScripts() {
  await applyContentScripts(await loadEnabled());
}

function applyUploadState(target, enabled) {
  return chrome.scripting.executeScript({
    target: target,
    world: 'MAIN',
    injectImmediately: true,
    func: function (value) {
      if (typeof globalThis.mailHanFixSetUploadEnabled === 'function') {
        globalThis.mailHanFixSetUploadEnabled(value);
      }
    },
    args: [enabled]
  });
}

async function updateOpenUploads(enabled, loadScripts) {
  var tabs = await chrome.tabs.query({ url: ['<all_urls>'] });
  var results = await Promise.allSettled(tabs.map(async function (tab) {
    var target = { tabId: tab.id, allFrames: true };
    if (loadScripts) {
      await chrome.scripting.executeScript({
        target: target, world: 'MAIN', files: ['normalize.js', 'content.js'], injectImmediately: true
      });
      await chrome.scripting.executeScript({
        target: target, world: 'ISOLATED', files: ['bridge.js'], injectImmediately: true
      });
    }
    await applyUploadState(target, enabled);
  }));
  var failed = results.filter(function (result) { return result.status === 'rejected'; }).length;
  if (failed) console.warn('Mail HanFix 설정을 즉시 적용하지 못한 탭:', failed);
  return failed;
}

function queueContentScriptTask(task) {
  contentScriptSync = contentScriptSync.then(task, task);
  return contentScriptSync;
}

function queueContentScriptSync() {
  return queueContentScriptTask(syncContentScripts);
}

async function loadEnabled() {
  var result = await chrome.storage.local.get([ENABLED_KEY, STORAGE_KEY]);
  if (typeof result[ENABLED_KEY] === 'boolean') return result[ENABLED_KEY];
  var legacyState = result[STORAGE_KEY];
  return !legacyState || legacyState.enabled !== false;
}

// 날짜 기준으로 일일 로그를 리셋
function getToday() {
  var now = new Date();
  var month = String(now.getMonth() + 1).padStart(2, '0');
  var day = String(now.getDate()).padStart(2, '0');
  return now.getFullYear() + '-' + month + '-' + day;
}

// 기본 상태
function getDefaultState() {
  return { enabled: true, today: getToday(), count: 0, log: [] };
}

// storage에서 상태 로드 및 날짜 변경 시 초기화
async function loadState() {
  var result = await chrome.storage.local.get(STORAGE_KEY);
  var state = result[STORAGE_KEY] || getDefaultState();

  if (state.today !== getToday()) {
    state.today = getToday();
    state.count = 0;
    state.log = [];
  }
  return state;
}

// storage에 상태 저장
async function saveState(state) {
  await chrome.storage.local.set({ [STORAGE_KEY]: state });
}

async function appendLog(entry) {
  var state = await loadState();
  state.count++;
  state.log.push(entry);
  if (state.log.length > 50) {
    state.log = state.log.slice(-50);
  }
  await saveState(state);
  updateBadge(state.count);
}

function queueLog(entry) {
  logWrite = logWrite.then(function () {
    return appendLog(entry);
  }, function () {
    return appendLog(entry);
  });
  return logWrite;
}

function isValidUploadLog(msg) {
  return msg
    && msg.kind === 'upload'
    && typeof msg.original === 'string'
    && typeof msg.normalized === 'string'
    && msg.original.length > 0
    && msg.normalized.length > 0
    && msg.original.length <= 512
    && msg.normalized.length <= 512
    && msg.original !== msg.normalized
    && normalizeKoreanName(msg.original) === msg.normalized;
}

// 배지 표시
function updateBadge(count) {
  chrome.action.setBadgeText({ text: '' });
}

// 로그에 표시할 호스트명 추출
function getHostFromUrl(url) {
  if (typeof url !== 'string' || url.length === 0) return '';
  try {
    return new URL(url).hostname || '';
  } catch (_) {
    return '';
  }
}

var normalizeKoreanName = globalThis.mailHanFixNormalizeKoreanName;
function needsNormalize(value) {
  if (typeof value !== 'string') return false;
  return normalizeKoreanName(value) !== value;
}

// 공개 페이지 메시지 대신 브라우저가 지정한 문서에 현재 설정을 적용한다.
chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg || msg.action !== 'sync-upload-enabled' || !sender.tab || !sender.documentId) return;

  queueContentScriptTask(async function () {
    var enabled = await loadEnabled();
    await applyUploadState({ tabId: sender.tab.id, documentIds: [sender.documentId] }, enabled);
  }).then(function () {
    sendResponse({ ok: true });
  }, function () {
    sendResponse({ ok: false });
  });
  return true;
});

// bridge.js에서 전달된 normalized 이벤트 처리
chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (msg.action === 'set-enabled' && typeof msg.enabled === 'boolean') {
    queueContentScriptTask(async function () {
      var previousEnabled = await loadEnabled();

      if (!msg.enabled) {
        await applyContentScripts(false);
        try {
          await chrome.storage.local.set({ [ENABLED_KEY]: false });
        } catch (error) {
          await applyContentScripts(previousEnabled);
          throw error;
        }
        return updateOpenUploads(false, false);
      }

      await chrome.storage.local.set({ [ENABLED_KEY]: true });
      try {
        await applyContentScripts(true);
      } catch (error) {
        await chrome.storage.local.set({ [ENABLED_KEY]: previousEnabled });
        await applyContentScripts(previousEnabled);
        throw error;
      }
      return updateOpenUploads(true, !previousEnabled);
    }).then(function (failedTabs) {
      sendResponse({ ok: true, failedTabs: failedTabs });
    }, function (error) {
      sendResponse({ ok: false, error: error && error.message ? error.message : String(error) });
    });
    return true;
  }

  if (msg.action !== 'normalized' || !isValidUploadLog(msg)) return;

  (async function () {
    if (!await loadEnabled()) return;
    await queueLog({
      kind: 'upload',
      original: msg.original,
      normalized: msg.normalized,
      time: new Date().toLocaleTimeString('ko-KR'),
      url: sender.tab ? sender.tab.url : '',
      site: sender.tab ? getHostFromUrl(sender.tab.url) : ''
    });
  })().then(function () {
    sendResponse({ ok: true });
  }, function (error) {
    console.error('Mail HanFix 업로드 기록 저장 실패:', error);
    sendResponse({ ok: false });
  });

  return true;
});

chrome.downloads.onDeterminingFilename.addListener(function (item, suggest) {
  if (!item || !needsNormalize(item.filename)) {
    suggest();
    return;
  }

  (async function () {
    try {
      if (!await loadEnabled()) {
        suggest();
        return;
      }
    } catch (_) {
      suggest();
      return;
    }

    var normalized = normalizeKoreanName(item.filename);
    suggest({ filename: normalized, conflictAction: 'uniquify' });
    queueLog({
      kind: 'download',
      original: item.filename,
      normalized: normalized,
      time: new Date().toLocaleTimeString('ko-KR'),
      url: item.finalUrl || item.url || '',
      site: getHostFromUrl(item.finalUrl || item.url || '')
    }).catch(function (error) {
      console.error('Mail HanFix 다운로드 기록 저장 실패:', error);
    });
  })();

  return true;
});

// 설치 직후 배지 초기화
chrome.runtime.onInstalled.addListener(async function () {
  var state = await loadState();
  updateBadge(state.count);
  await queueContentScriptSync();
});

// 브라우저 시작 시 배지 초기화
chrome.runtime.onStartup.addListener(async function () {
  var state = await loadState();
  updateBadge(state.count);
  await queueContentScriptSync();
});

chrome.storage.onChanged.addListener(function (changes, areaName) {
  if (areaName !== 'local' || !changes[ENABLED_KEY]) return;
  queueContentScriptSync().catch(function (error) {
    console.error('Mail HanFix 스크립트 상태 동기화 실패:', error);
  });
});

queueContentScriptSync().catch(function (error) {
  console.error('Mail HanFix 스크립트 초기화 실패:', error);
});
