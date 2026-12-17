(() => {
  'use strict';
  const dialog = document.getElementById('profileCoverEditor');
  if (!dialog) return;
  const form = document.getElementById('profileCoverForm');
  const preview = form.querySelector('.cover-preview');
  const position = form.elements.position;
  const upload = form.elements.cover;
  const radios = Array.from(form.querySelectorAll('[name=preset]'));
  const status = form.querySelector('.cover-status');
  const card = document.querySelector('.me-card');
  let saved = { key:form.dataset.coverKey, url:form.dataset.coverUrl, y:Number(form.dataset.coverY) };
  let current, objectUrl, saving = false, drag, imageSequence = 0, pendingFile = null, imagePreparing = false;
  function message(text, error = false) {
    status.textContent = text;
    status.toggleAttribute('data-error',error);
  }
  function release() {
    pendingFile = null; imagePreparing = false;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }
  function paint() {
    preview.style.backgroundImage = 'url("' + current.url + '")';
    preview.style.backgroundPosition = 'center ' + current.y + '%';
    position.value = current.y;
    radios.forEach(radio => radio.checked = radio.value === current.key);
  }
  function choosePreset(key) {
    imageSequence++; release(); upload.value = '';
    const radio = radios.find(radio => radio.value === key);
    current = { key, url:radio.closest('label').querySelector('img').getAttribute('src'), y:50 };
    paint(); message('预览已更新，保存后应用。');
  }
  document.querySelector('[data-cover-open]').addEventListener('click',() => {
    if (!matchMedia('(max-width:767px)').matches) return;
    imageSequence++; release(); upload.value = ''; current = {...saved}; paint(); message('');
    dialog.showModal();
  });
  form.querySelector('[data-cover-close]').addEventListener('click',() => { if (!saving) dialog.close(); });
  dialog.addEventListener('cancel',event => { if (saving) event.preventDefault(); });
  dialog.addEventListener('close',() => { imageSequence++; release(); drag = null; });
  form.querySelector('[data-cover-reset]').addEventListener('click',() => choosePreset('campus'));
  radios.forEach(radio => radio.addEventListener('change',() => choosePreset(radio.value)));
  position.addEventListener('input',() => { current.y = Number(position.value); paint(); });
  preview.addEventListener('pointerdown',event => {
    if (saving) return;
    drag = { id:event.pointerId, start:event.clientY, y:current.y };
    preview.setPointerCapture(event.pointerId);
  });
  preview.addEventListener('pointermove',event => {
    if (!drag || drag.id !== event.pointerId) return;
    // 以实际图片超出预览框的高度计算拖动位移。
    if (!previewImage.naturalWidth) return;
    const extra = Math.max(1, (previewImage.height / previewImage.width * preview.clientWidth) - preview.clientHeight);
    current.y = Math.round(Math.max(0,Math.min(100,drag.y - (event.clientY-drag.start)*100/extra)));
    paint();
  });
  const previewImage = new Image();
  const watch = new MutationObserver(() => { if (current && previewImage.src !== new URL(current.url,location.href).href) previewImage.src = current.url; });
  watch.observe(preview,{attributes:true,attributeFilter:['style']});
  preview.addEventListener('pointerup',() => drag = null);
  preview.addEventListener('pointercancel',() => drag = null);
  preview.addEventListener('keydown',event => {
    if (!['ArrowUp','ArrowDown'].includes(event.key) || saving) return;
    event.preventDefault();
    current.y = Math.max(0,Math.min(100,current.y + (event.key === 'ArrowDown' ? 2 : -2))); paint();
  });

  upload.addEventListener('change',async () => {
    const sequence = ++imageSequence, file = upload.files[0];
    imagePreparing = false;
    if (!file) return;
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 5*1024*1024) {
      upload.value = ''; message('请选择 5MB 以内的 JPG、PNG 或 WebP 图片。',true); return;
    }
    imagePreparing = true;
    const url = URL.createObjectURL(file), image = new Image(); image.src = url;
    try { await image.decode(); } catch {
      URL.revokeObjectURL(url);
      if (sequence === imageSequence) { imagePreparing = false; upload.value = ''; message('这张图片无法打开，请重新选择。',true); } return;
    }
    if (sequence !== imageSequence || !dialog.open) { URL.revokeObjectURL(url); return; }
    release(); pendingFile = file; objectUrl = url; current = {key:'custom',url,y:50}; paint(); message('可以拖动图片调整位置。');
  });
  form.addEventListener('submit',async event => {
    event.preventDefault();
    if (saving || !current) return;
    if (imagePreparing) { message('图片正在准备中，请稍后保存。'); return; }
    const body = new FormData();
    body.set('preset',current.key.startsWith('/uploads/') ? 'custom' : current.key);
    body.set('position',String(current.y));
    if (pendingFile) body.set('cover',pendingFile);
    saving = true; message('正在保存…');
    const controls = Array.from(form.querySelectorAll('input,button'));
    controls.forEach(control => control.disabled = true);
    try {
      const response = await fetch(form.action,{method:'POST',body});
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.message || '保存失败，请重试。');
      saved = data.cover;
      card.style.setProperty('--profile-cover','url("' + saved.url + '")');
      card.style.setProperty('--profile-cover-y',saved.y + '%');
      const feedback = document.querySelector('.profile-save-feedback');
      if (feedback) feedback.textContent = '背景已保存';
      dialog.close();
    } catch (error) { message(error.message || '网络暂时不可用，请重试。',true); }
    finally { saving = false; controls.forEach(control => control.disabled = false); }
  });
})();