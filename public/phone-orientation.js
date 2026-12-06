(function () {
  const screen = window.screen;
  const shortSide = Math.min(screen.width, screen.height);
  if (shortSide > 600 || !matchMedia('(hover: none) and (pointer: coarse)').matches) return;

  const viewport = document.querySelector('meta[name="viewport"]');
  const originalViewport = viewport.content;
  const desktopViewport = 'width=1280, initial-scale=1, minimum-scale=1, viewport-fit=cover';

  function updateOrientation() {
    const type = screen.orientation && screen.orientation.type;
    let landscape = screen.width > screen.height;
    if (type) {
      landscape = type.startsWith('landscape');
    } else if (typeof window.orientation === 'number') {
      landscape = Math.abs(window.orientation) === 90;
    }

    document.documentElement.dataset.phoneView = landscape ? 'landscape' : 'portrait';
    const content = landscape ? desktopViewport : originalViewport;
    if (viewport.content !== content) viewport.content = content;
  }

  updateOrientation();
  screen.orientation?.addEventListener('change', updateOrientation);
  window.addEventListener('orientationchange', updateOrientation);
  window.addEventListener('resize', updateOrientation);
})();
