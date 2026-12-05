(function () {
  'use strict';
  var menu=document.querySelector('.admin-mobile-navigation');
  if(menu) {
    var narrow=window.matchMedia('(max-width:899px)');
    menu.open=!narrow.matches;
    if(narrow.addEventListener)narrow.addEventListener('change',function(event){menu.open=!event.matches;});
  }
  document.querySelectorAll('.admin-primary .table-scroll').forEach(function(wrap) {
    var hint=document.createElement('p'); hint.className='admin-scroll-hint'; hint.textContent='表格可左右滑动，查看完整字段与操作。';
    wrap.after(hint);
    function sync() {
      var overflow=wrap.scrollWidth>wrap.clientWidth+1;
      hint.hidden=!overflow;
      if(overflow) {wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label','管理数据表格，可横向滚动');}
      else {wrap.removeAttribute('tabindex');wrap.removeAttribute('role');wrap.removeAttribute('aria-label');}
    }
    sync(); if(window.ResizeObserver)new ResizeObserver(sync).observe(wrap);
    else window.addEventListener('resize',sync);
  });
})();
