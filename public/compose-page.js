(function () {
  'use strict';
  var form = document.getElementById('composeForm');
  if (!form) return;
  var tip = document.getElementById('composeTip');
  var title = document.getElementById('postTitle');
  var titleCount = document.getElementById('composeTitleCount');
  var tips = {
    discussion: '抛出一个话题吧，说说你的看法，也邀请同学一起聊聊。',
    help: '说说你卡在哪里、试过什么方法，以及希望获得什么帮助。',
    share: '最想推荐给同学的是什么？写下真实体验和你的小发现吧。',
    lost: '补充时间、地点和物品特征；认领时留一点只有失主知道的细节。',
    secondhand: '写清物品成色、价格和交接方式，让有需要的同学放心了解。'
  };
  function syncTip() {
    var selected = form.querySelector('[name="post_type"]:checked');
    tip.textContent = tips[selected ? selected.value : 'discussion'] || tips.discussion;
  }
  form.addEventListener('change', function (event) {
    if (event.target.name === 'zone' || event.target.name === 'post_type') syncTip();
  });
  function syncTitle() { titleCount.textContent = title.value.length + ' / 40'; }
  title.addEventListener('input', syncTitle);
  syncTitle();
  syncTip();

  var picker = document.getElementById('composeTopicPicker');
  var pickerOptions = document.getElementById('topicPickerOptions');
  var pickerStatus = document.getElementById('topicPickerStatus');
  var tags = document.getElementById('postTags');
  function selectedTags() {
    return tags.value.split(/\s+/).map(function (tag) { return tag.replace(/^#+/, ''); }).filter(Boolean);
  }
  function syncGallery() {
    var selected = selectedTags();
    pickerOptions.querySelectorAll('[data-picker-tag]').forEach(function (button) {
      var on = selected.indexOf(button.dataset.pickerTag) !== -1;
      button.classList.toggle('on', on);
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
      button.querySelector('.picker-choice').textContent = on ? '✓ 已选择' : '+ 选择';
    });
    syncPickerStatus();
  }
  var topicRequest = 0;
  async function renderTopics() {
    var request = ++topicRequest;
    pickerOptions.textContent = '正在打开话题广场…';
    pickerOptions.setAttribute('aria-busy', 'true');
    try {
      var response = await fetch('/student/topics', { headers: { Accept: 'text/html' } });
      if (!response.ok) throw new Error('topics unavailable');
      var doc = new DOMParser().parseFromString(await response.text(), 'text/html');
      var sections = doc.querySelectorAll('.topic-scope');
      if (!sections.length) throw new Error('topics missing');
      if (request !== topicRequest) return;
      pickerOptions.replaceChildren();
      sections.forEach(function (source) {
        var section = document.createElement('section');
        section.className = 'card topic-scope';
        var heading = document.createElement('h3');
        heading.className = 'ts-title';
        heading.textContent = source.querySelector('.ts-title').textContent.trim();
        section.appendChild(heading);
        var grid = document.createElement('div');
        grid.className = 'topic-grid';
        source.querySelectorAll('.topic-card').forEach(function (card) {
          var name = card.querySelector('.tc-name').textContent.trim().replace(/^#/, '');
          var button = document.createElement('button');
          button.type = 'button';
          button.className = 'topic-card picker-topic-card';
          button.dataset.pickerTag = name;
          [['tc-name', '#' + name], ['tc-count', card.querySelector('.tc-count').textContent], ['picker-choice', '+ 选择']].forEach(function (part) {
            var span = document.createElement('span');
            span.className = part[0];
            span.textContent = part[1];
            button.appendChild(span);
          });
          button.addEventListener('click', function () {
            var selected = selectedTags();
            var index = selected.indexOf(name);
            if (index !== -1) selected.splice(index, 1);
            else {
              if (selected.length >= 5) { pickerStatus.textContent = '最多选择 5 个话题，请先取消一个已有话题。'; return; }
              selected.push(name);
            }
            var value = selected.map(function (tag) { return '#' + tag; }).join(' ');
            if (value.length > tags.maxLength) { pickerStatus.textContent = '话题总长度超过上限，请减少话题后再选。'; return; }
            tags.value = value;
            tags.dispatchEvent(new Event('input', { bubbles: true }));
            syncGallery();
          });
          grid.appendChild(button);
        });
        if (!grid.children.length) grid.textContent = '这个分类暂无话题。';
        section.appendChild(grid);
        pickerOptions.appendChild(section);
      });
      syncGallery();
    } catch (error) {
      if (request !== topicRequest) return;
      pickerOptions.textContent = '话题暂时无法加载，请重试。已写内容不会丢失。';
      var retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'btn btn-ghost';
      retry.textContent = '重新加载';
      retry.addEventListener('click', renderTopics);
      pickerOptions.appendChild(retry);
    } finally {
      if (request === topicRequest) pickerOptions.removeAttribute('aria-busy');
    }
  }
  function syncPickerStatus() {
    var count = tags.value.split(/\s+/).filter(function (tag) { return tag.replace(/^#+/, ''); }).length;
    pickerStatus.textContent = count >= 5 ? '已选择 ' + count + ' 个话题。最多选择 5 个，可先取消已有话题。' : '已选择 ' + count + ' / 5 个话题';
  }
  document.getElementById('openTopicPicker').addEventListener('click', function () {
    renderTopics();
    picker.showModal();
  });
  document.getElementById('closeTopicPicker').addEventListener('click', function () { picker.close(); });

  var drop = document.getElementById('composeDropzone');
  var input = document.getElementById('postImages');
  ['dragenter', 'dragover'].forEach(function (name) {
    drop.addEventListener(name, function (event) {
      event.preventDefault();
      drop.classList.add('is-dragging');
    });
  });
  drop.addEventListener('dragleave', function (event) {
    if (!drop.contains(event.relatedTarget)) drop.classList.remove('is-dragging');
  });
  drop.addEventListener('drop', function (event) {
    event.preventDefault();
    drop.classList.remove('is-dragging');
    var status = input.__uploadStatus;
    if (input.disabled || input.__uploadPending) {
      if (status) status.textContent = '图片正在准备中，请稍后再添加。';
      return;
    }
    var added = Array.from(event.dataTransfer ? event.dataTransfer.files : []);
    if (!added.length) return;
    var files = Array.from(input.files || []).concat(added);
    if (files.length > 9 || files.some(function (f) { return !/^image\/(png|jpe?g|gif|webp)$/i.test(f.type) || f.size > 5 * 1024 * 1024; })) {
      if (status) status.textContent = '最多添加 9 张 PNG、JPG、GIF 或 WebP 图片，单张不超过 5 MB。';
      return;
    }
    try {
      var transfer = new DataTransfer();
      files.forEach(function (file) { transfer.items.add(file); });
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (error) {
      if (status) status.textContent = '当前浏览器不支持拖放，请点击上方区域选择图片。';
    }
  });
})();
