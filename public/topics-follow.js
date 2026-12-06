(function () {
  'use strict';
  var status = document.getElementById('topicFollowStatus');
  document.querySelectorAll('form[data-topic-name]').forEach(function (form) {
    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      event.stopPropagation();
      var button = form.querySelector('button[type="submit"]');
      if (button.disabled) return;
      var name = form.dataset.topicName;
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      status.textContent = '';
      try {
        var response = await fetch(form.action, {
          method: 'POST',
          headers: { 'X-Requested-With': 'XMLHttpRequest', 'Accept': 'application/json' },
          body: new URLSearchParams(new FormData(form))
        });
        if (!(response.headers.get('content-type') || '').includes('application/json')) {
          throw new Error('登录状态已失效，请重新登录后再试。');
        }
        var result = await response.json();
        if (!response.ok || typeof result.following !== 'boolean') {
          throw new Error(result.error || '操作失败，请重试。');
        }
        form.action = '/student/topics/' + encodeURIComponent(name) + '/' + (result.following ? 'unfollow' : 'follow');
        button.classList.toggle('on', result.following);
        button.classList.toggle('is-followed', result.following);
        button.setAttribute('aria-label', (result.following ? '取消关注 ' : '关注 ') + name);
        button.querySelector('span').textContent = result.following ? '取消关注' : '关注';
        var icon = button.querySelector('svg');
        if (icon) icon.innerHTML = result.following
          ? '<path d="M20 6 9 17l-5-5"></path>'
          : '<path d="M12 5v14M5 12h14"></path>';
        status.textContent = result.following ? '已关注 ' + name : '已取消关注 ' + name + '，再次点击可恢复关注。';
        window.dispatchEvent(new Event('topics-follow-changed'));
      } catch (error) {
        status.textContent = error.message || '操作失败，请重试。';
        alert(status.textContent);
      } finally {
        button.disabled = false;
        button.removeAttribute('aria-busy');
      }
    });
  });
})();
