// 격리된 확장 컨텍스트에서 업로드 설정을 동기화하고 변환 기록을 전달한다.
(function () {
  if (globalThis.mailHanFixBridgeLoaded) return;
  globalThis.mailHanFixBridgeLoaded = true;

  var ENABLED_KEY = 'mail-hanfix-enabled';
  var MSG_TYPE = 'mail-hanfix';

  function requestUploadState() {
    chrome.runtime.sendMessage({ action: 'sync-upload-enabled' }).then(function (result) {
      if (!result || !result.ok) console.warn('Mail HanFix 업로드 상태를 동기화하지 못했습니다.');
    }).catch(function (error) {
      console.warn('Mail HanFix 업로드 상태를 동기화하지 못했습니다.', error);
    });
  }

  chrome.storage.onChanged.addListener(function (changes, areaName) {
    if (areaName === 'local' && changes[ENABLED_KEY]) requestUploadState();
  });
  requestUploadState();

  window.addEventListener('message', function (event) {
    if (event.source !== window) return;
    if (!event.data || event.data.type !== MSG_TYPE) return;
    if (event.data.action !== 'normalized') return;
    if (!chrome.runtime || !chrome.runtime.id) return;

    chrome.runtime.sendMessage({
      action: 'normalized',
      kind: 'upload',
      original: event.data.original,
      normalized: event.data.normalized
    }).catch(function () {});
  });
})();
