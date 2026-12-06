(function () {
  'use strict';
  var panel = document.getElementById('my-followed-topics');
  if (!panel) return;
  var list = panel.querySelector('[data-followed-list]');
  var totalBadge = panel.querySelector('[data-followed-total]');
  var announcement = panel.querySelector('[data-followed-announcement]');
  var signature = '';
  var busy = false;
  async function refresh() {
    if (busy || document.hidden) return;
    busy = true;
    var controller = new AbortController();
    var timeout = setTimeout(function () { controller.abort(); }, 10000);
    try {
      var response = await fetch('/student/topics/updates', { cache: 'no-store', signal: controller.signal });
      if (!response.ok || !response.headers.get('content-type').includes('application/json')) return;
      var data = await response.json();
      if (!Array.isArray(data.topics)) return;
      var next = JSON.stringify(data.topics);
      if (next === signature || list.contains(document.activeElement)) return;
      var first = !signature;
      signature = next;
      var total = 0;
      list.replaceChildren();
      data.topics.forEach(function (topic) {
        total += topic.newCount;
        var link = document.createElement('a');
        link.className = 'followed-topic-link';
        link.href = '/student/tag/' + encodeURIComponent(topic.name);
        var name = document.createElement('span');
        name.textContent = '#' + topic.name;
        link.appendChild(name);
        if (topic.newCount) {
          var badge = document.createElement('b');
          badge.className = 'followed-new';
          badge.textContent = topic.newCount + ' 新帖';
          link.appendChild(badge);
        }
        list.appendChild(link);
      });
      if (!data.topics.length) {
        var empty = document.createElement('p');
        empty.className = 'ig-side-empty';
        empty.textContent = '还没有关注话题，去话题广场看看。';
        list.appendChild(empty);
      }
      totalBadge.hidden = !total;
      totalBadge.textContent = total + ' 条新帖';
      if (!first) announcement.textContent = total ? '关注话题已更新，共 ' + total + ' 条新帖。' : '关注话题已更新，暂无新帖。';
    } catch (error) { /* 网络异常时保留已有内容，下一次刷新重试。 */ }
    finally { clearTimeout(timeout); busy = false; }
  }
  setInterval(refresh, 30000);
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('focus', refresh);
  window.addEventListener('topics-follow-changed', refresh);
  refresh();
})();
