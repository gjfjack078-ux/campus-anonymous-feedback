(function () {
  'use strict';
  var settings = document.getElementById('avatarSettingsForm');
  if (settings) {
    var section = document.getElementById('avatarSettings');
    var summaryStatus = section.querySelector('[data-avatar-summary-status]');
    var saved = new URLSearchParams(location.search).get('avatar') === 'saved';
    if (saved) {
      var feedback = document.querySelector('.profile-save-feedback');
      if (feedback) feedback.textContent = '头像已保存';
    }
    if (saved) summaryStatus.textContent = '头像已保存';
    section.addEventListener('toggle', function () { summaryStatus.textContent = section.open ? '点击收起设置' : saved ? '头像已保存' : '点击展开设置'; });
    function openFromLink() { if (location.hash === '#avatarSettings') section.open = true; }
    openFromLink(); window.addEventListener('hashchange', openFromLink);
    settings.addEventListener('change', function (event) {
      var radio = event.target;
      if (radio.type !== 'radio') return;
      var preview = settings.querySelector('[data-avatar-preview="' + radio.name + '"]');
      if (!preview) return;
      preview.replaceChildren(radio.closest('label').querySelector('.avatar').cloneNode(true));
      settings.querySelector('[data-avatar-save-status]').textContent = '预览已更新，点击“保存头像”应用。';
    });
    if (new URLSearchParams(location.search).get('avatar') === 'saved') settings.querySelector('[data-avatar-save-status]').textContent = '头像已保存，新发布的帖子和评论将使用对应头像。';
  }
  document.querySelectorAll('[data-publish-identity]').forEach(function (preview) {
    var form = preview.closest('form');
    var toggle = form.querySelector('[name="is_anonymous"]');
    if (!toggle) return;
    function sync() {
      preview.querySelector('[data-identity-anonymous]').hidden = !toggle.checked;
      preview.querySelector('[data-identity-real]').hidden = toggle.checked;
    }
    toggle.addEventListener('change', sync); sync();
  });
})();
