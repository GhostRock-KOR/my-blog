// 로컬 미리보기 서버(scripts/serve.js)에서만 '업데이트' 버튼을 보여준다.
// 정적 호스팅에서는 /api/update가 없으므로 버튼이 계속 숨겨진다.
(function () {
  var button = document.querySelector('.update-button');
  var status = document.querySelector('.update-status');
  if (!button || !window.fetch) return;

  var ENDPOINT = '/api/update';
  var POLL_MS = 1000;
  var label = button.textContent;

  function setStatus(message) {
    if (status) status.textContent = message;
  }

  function setBusy(busy) {
    button.disabled = busy;
    button.setAttribute('aria-busy', busy ? 'true' : 'false');
    button.textContent = busy ? '업데이트 중…' : label;
  }

  function getState() {
    return fetch(ENDPOINT, { cache: 'no-store' }).then(function (response) {
      return response.ok ? response.json() : null;
    });
  }

  function finish(job) {
    if (job.status === 'done') {
      setStatus(job.result.created ? '새 글을 만들었습니다.' : '오늘 글을 갱신했습니다.');
      window.location.href = job.result.url;
      return;
    }
    setBusy(false);
    setStatus(job.error);
    window.alert(job.error);
  }

  function watch(id) {
    getState()
      .then(function (data) {
        var job = data && data.job;
        if (!job || job.id !== id) throw new Error('업데이트 상태를 확인할 수 없습니다.');
        if (job.status === 'running') window.setTimeout(function () { watch(id); }, POLL_MS);
        else finish(job);
      })
      .catch(function (error) {
        setBusy(false);
        setStatus(error.message);
      });
  }

  getState()
    .then(function (data) {
      if (!data || !data.available) return;
      button.hidden = false;
      // 다른 탭에서 시작한 작업이 진행 중이면 이어서 지켜본다.
      if (data.job && data.job.status === 'running') {
        setBusy(true);
        watch(data.job.id);
      }
    })
    .catch(function () {});

  button.addEventListener('click', function () {
    setBusy(true);
    setStatus('최신 종가와 뉴스를 가져오는 중입니다.');

    fetch(ENDPOINT, { method: 'POST', headers: { 'X-Blog-Update': '1' } })
      .then(function (response) {
        return response.json().catch(function () { return {}; }).then(function (data) {
          if (response.status === 409 && data.job) return data.job;
          if (!response.ok || !data.ok) throw new Error(data.error || '업데이트를 시작하지 못했습니다.');
          return data.job;
        });
      })
      .then(function (job) { watch(job.id); })
      .catch(function (error) {
        setBusy(false);
        setStatus(error.message);
        window.alert(error.message);
      });
  });
})();
