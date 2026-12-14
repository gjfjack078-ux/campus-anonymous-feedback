(() => {
  const drawer = document.getElementById('campusDrawer');
  const trigger = document.querySelector('.drawer-trigger');
  const mobile = matchMedia('(max-width: 767px)');
  const announcements = document.getElementById('announcementSheet');
  if (announcements) {
    announcements.querySelector('button').addEventListener('click', () => announcements.close());
    announcements.addEventListener('click', event => {
      if (event.target === announcements && event.clientY < announcements.getBoundingClientRect().top) announcements.close();
    });
  }
  trigger.addEventListener('click', () => {
    drawer.showModal();
    drawer.scrollTop = 0;
    trigger.setAttribute('aria-expanded', 'true');
  });
  drawer.addEventListener('close', () => trigger.setAttribute('aria-expanded', 'false'));
  drawer.addEventListener('click', event => {
    if (event.target === drawer || event.target.closest('[data-drawer-close],a')) drawer.close();
  });
  document.addEventListener('click', event => {
    const panel = event.target.closest('[data-drawer-panel]');
    if (!panel) return;
    drawer.close();
    if (panel.dataset.drawerPanel === 'announcements') {
      announcements.querySelectorAll('details[open]').forEach(item => { item.open = false; });
      announcements.showModal();
      announcements.querySelector('.home-announcements').scrollTop = 0;
      return;
    }
    const selector = panel.dataset.drawerPanel === 'drafts' ? '[data-browse-drafts]' : '[data-browse]';
    document.querySelector('.ig-right ' + selector).click();
  });
  mobile.addEventListener('change', () => { if (!mobile.matches) { drawer.close(); announcements?.close(); } });
})();
