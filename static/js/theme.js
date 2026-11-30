(function () {
  var KEY = 'theme';
  var root = document.documentElement;
  var button = document.querySelector('.theme-toggle');
  var systemDark = window.matchMedia('(prefers-color-scheme: dark)');

  function getStored() {
    try {
      var value = localStorage.getItem(KEY);
      return value === 'light' || value === 'dark' ? value : null;
    } catch (error) {
      return null;
    }
  }

  function store(theme) {
    try {
      localStorage.setItem(KEY, theme);
    } catch (error) {
      // 저장할 수 없어도 현재 페이지의 테마 전환은 유지한다.
    }
  }

  function apply(theme) {
    root.setAttribute('data-theme', theme);
    if (button) {
      button.setAttribute('aria-label', theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환');
    }
  }

  apply(root.getAttribute('data-theme') || (systemDark.matches ? 'dark' : 'light'));

  if (button) {
    button.addEventListener('click', function () {
      var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      store(next);
      apply(next);
    });
  }

  systemDark.addEventListener('change', function (event) {
    if (!getStored()) apply(event.matches ? 'dark' : 'light');
  });

  window.addEventListener('storage', function (event) {
    if (event.key === KEY) apply(getStored() || (systemDark.matches ? 'dark' : 'light'));
  });
})();
