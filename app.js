(() => {
  'use strict';

  const STORAGE_KEYS = {
    lang: 'portfolio-lang',
    theme: 'portfolio-theme',
  };

  const VALID_LANGS = new Set(['en', 'vi']);
  const VALID_THEMES = new Set(['light', 'dark']);
  const COPY_ICON_DURATION_MS = 2200;
  const COPY_TOAST_DURATION_MS = 3000;
  const CLOCK_INTERVAL_MS = 30000;
  const REVEAL_STAGGER_STEP_MS = 45;
  const REVEAL_STAGGER_MAX_MS = 180;

  function readStorage(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage errors in restricted browsing contexts.
    }
  }

  function resolveInitialSetting(paramName, storageKey, validSet, fallback) {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get(paramName);
    if (fromUrl && validSet.has(fromUrl)) {
      return fromUrl;
    }

    const fromStorage = readStorage(storageKey);
    if (fromStorage && validSet.has(fromStorage)) {
      return fromStorage;
    }

    return fallback;
  }

  function legacyCopyText(text) {
    const previousFocus = document.activeElement;
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0;pointer-events:none;';
    document.body.append(field);
    field.select();

    try {
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      field.remove();
      if (previousFocus && typeof previousFocus.focus === 'function') {
        previousFocus.focus({ preventScroll: true });
      }
    }
  }

  function formatHcmcTime() {
    try {
      const formatter = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      });
      return formatter.format(new Date());
    } catch {
      const now = new Date();
      const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
      const hcmc = new Date(utcMs + 7 * 3600000);
      const hh = String(hcmc.getHours()).padStart(2, '0');
      const mm = String(hcmc.getMinutes()).padStart(2, '0');
      return `${hh}:${mm}`;
    }
  }

  function init() {
    const root = document.documentElement;
    const siteHeader = document.querySelector('.site-header');
    const titleEl = document.querySelector('title[data-en][data-vi]');
    const langToggle = document.getElementById('lang-toggle');
    const langOptions = document.querySelectorAll('.lang-opt[data-lang-opt]');
    const themeToggle = document.getElementById('theme-toggle');
    const mobileToggle = document.getElementById('mobile-toggle');
    const navMenu = document.getElementById('nav-menu');
    const navLinks = Array.from(document.querySelectorAll('.nav-link'));
    const filterButtons = Array.from(document.querySelectorAll('.filter-btn[data-filter]'));
    const projectRows = Array.from(document.querySelectorAll('.project-row[data-category]'));
    const projectCountEl = document.getElementById('project-count');
    const copyEmailBtn = document.getElementById('copy-email-btn');
    const copyToast = document.getElementById('copy-toast');
    const liveClockEl = document.getElementById('live-clock');
    const gridCanvas = document.getElementById('ambient-grid-canvas');
    const revealEls = Array.from(document.querySelectorAll('[data-reveal]'));

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const finePointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)');

    let currentLang = resolveInitialSetting('lang', STORAGE_KEYS.lang, VALID_LANGS, 'en');
    let currentTheme = resolveInitialSetting('theme', STORAGE_KEYS.theme, VALID_THEMES, 'light');
    let activeFilter = 'all';
    let toastTimer = null;
    let copyIconTimer = null;
    let clockIntervalId = null;
    let activeToastState = null;
    let lastAnnouncement = '';
    let revealObserver = null;
    let blueprintController = null;
    let transitionCounter = 0;

    function isReducedMotion() {
      return reducedMotionQuery.matches;
    }

    function withViewTransition(fn, { animateRows = false } = {}) {
      if (typeof document.startViewTransition !== 'function' || isReducedMotion()) {
        fn();
        return;
      }

      const token = ++transitionCounter;
      if (animateRows) {
        projectRows.forEach((row, index) => {
          row.style.viewTransitionName = `project-row-${index}`;
        });
      }

      let transition;
      try {
        transition = document.startViewTransition(() => {
          fn();
        });
      } catch {
        if (animateRows) {
          for (const row of projectRows) {
            row.style.viewTransitionName = '';
          }
        }
        fn();
        return;
      }

      if (transition && transition.finished) {
        transition.finished
          .catch(() => {})
          .finally(() => {
            if (animateRows && token === transitionCounter) {
              for (const row of projectRows) {
                row.style.viewTransitionName = '';
              }
            }
          });
      }
    }

    function updateLiveClock() {
      if (!liveClockEl) return;
      const prefix = currentLang === 'vi' ? 'TP. HỒ CHÍ MINH · UTC+7' : 'HO CHI MINH CITY · UTC+7';
      liveClockEl.textContent = `${prefix} · ${formatHcmcTime()}`;
    }

    function startClockTimer() {
      if (clockIntervalId !== null || document.hidden || !liveClockEl) return;
      clockIntervalId = window.setInterval(updateLiveClock, CLOCK_INTERVAL_MS);
    }

    function stopClockTimer() {
      if (clockIntervalId === null) return;
      window.clearInterval(clockIntervalId);
      clockIntervalId = null;
    }

    function updateScrollMetrics() {
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const pct = maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0;
      root.style.setProperty('--scroll-pct', pct.toFixed(4));
      if (siteHeader) {
        siteHeader.classList.toggle('is-scrolled', window.scrollY > 8);
      }
    }

    let scrollRafPending = false;
    function scheduleScrollUpdate() {
      if (scrollRafPending) return;
      scrollRafPending = true;
      window.requestAnimationFrame(() => {
        scrollRafPending = false;
        updateScrollMetrics();
      });
    }

    function updateProjectCount(visibleCount) {
      if (!projectCountEl) return;
      const total = Number(projectCountEl.dataset.total) || projectRows.length;
      const enText = `Showing ${visibleCount} of ${total}`;
      const viText = `Hiển thị ${visibleCount} / ${total}`;
      projectCountEl.dataset.en = enText;
      projectCountEl.dataset.vi = viText;
      projectCountEl.textContent = currentLang === 'vi' ? viText : enText;
    }

    function applyFilter(filterValue, { revealMatched = false } = {}) {
      activeFilter = filterValue;
      let visibleCount = 0;

      for (const row of projectRows) {
        const categories = (row.dataset.category || '').trim().split(/\s+/).filter(Boolean);
        const matches = filterValue === 'all' || categories.includes(filterValue);
        row.classList.toggle('is-hidden', !matches);
        row.hidden = !matches;
        if (matches) {
          visibleCount += 1;
          if (revealMatched && row.hasAttribute('data-reveal')) {
            row.style.setProperty('--stagger-delay', '0ms');
            row.classList.add('is-visible');
            if (revealObserver) {
              revealObserver.unobserve(row);
            }
          }
        }
      }

      for (const btn of filterButtons) {
        const isSelected = btn.dataset.filter === filterValue;
        btn.classList.toggle('is-active', isSelected);
        btn.setAttribute('aria-pressed', String(isSelected));
      }

      updateProjectCount(visibleCount);
      scheduleScrollUpdate();
    }

    function getToastMessage(state, lang) {
      if (!copyToast || !state) return '';
      if (state === 'copied') {
        return lang === 'vi' ? copyToast.dataset.viCopied : copyToast.dataset.enCopied;
      }
      return lang === 'vi' ? copyToast.dataset.viError : copyToast.dataset.enError;
    }

    function applyLanguage(lang) {
      currentLang = VALID_LANGS.has(lang) ? lang : 'en';
      root.lang = currentLang;
      root.dataset.lang = currentLang;

      const translatableEls = document.querySelectorAll('[data-en][data-vi]');
      for (const el of translatableEls) {
        const text = el.dataset[currentLang];
        if (typeof text === 'string') {
          el.textContent = text;
        }
      }

      if (titleEl) {
        const nextTitle = titleEl.dataset[currentLang];
        if (typeof nextTitle === 'string') {
          document.title = nextTitle;
        }
      }

      for (const opt of langOptions) {
        opt.classList.toggle('is-active', opt.dataset.langOpt === currentLang);
      }

      if (activeToastState && copyToast) {
        copyToast.textContent = getToastMessage(activeToastState, currentLang) || '';
      }

      updateLiveClock();
    }

    function applyTheme(theme) {
      currentTheme = VALID_THEMES.has(theme) ? theme : 'light';
      root.dataset.theme = currentTheme;
      if (themeToggle) {
        themeToggle.setAttribute('aria-pressed', String(currentTheme === 'dark'));
      }
      if (blueprintController) {
        blueprintController.redraw();
      }
    }

    function setMobileMenuOpen(isOpen) {
      if (!mobileToggle || !navMenu) return;
      navMenu.classList.toggle('is-open', isOpen);
      mobileToggle.setAttribute('aria-expanded', String(isOpen));
    }

    function showCopySuccessFeedback() {
      if (!copyEmailBtn) return;
      window.clearTimeout(copyIconTimer);
      copyEmailBtn.classList.add('is-copied');
      copyIconTimer = window.setTimeout(() => {
        copyEmailBtn.classList.remove('is-copied');
      }, COPY_ICON_DURATION_MS);
    }

    function showCopyToast(state) {
      if (!copyToast) return;
      window.clearTimeout(toastTimer);
      activeToastState = state;

      let message = getToastMessage(state, currentLang) || '';
      if (message && message === lastAnnouncement) {
        message += '\u00A0';
      }
      lastAnnouncement = message;

      copyToast.textContent = '';
      copyToast.dataset.state = state;
      copyToast.classList.add('is-visible');
      copyToast.classList.toggle('is-error', state === 'error');

      window.requestAnimationFrame(() => {
        if (activeToastState === state) {
          copyToast.textContent = message;
        }
      });

      toastTimer = window.setTimeout(() => {
        activeToastState = null;
        copyToast.textContent = '';
        copyToast.classList.remove('is-visible', 'is-error');
        delete copyToast.dataset.state;
      }, COPY_TOAST_DURATION_MS);
    }

    async function handleCopyEmail() {
      if (!copyEmailBtn) return;
      const email = copyEmailBtn.dataset.copy;
      if (!email) return;

      let copied = false;
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          await navigator.clipboard.writeText(email);
          copied = true;
        } catch {
          copied = legacyCopyText(email);
        }
      } else {
        copied = legacyCopyText(email);
      }

      if (copied) {
        showCopySuccessFeedback();
      }
      showCopyToast(copied ? 'copied' : 'error');
    }

    function setActiveNavLink(sectionId) {
      if (!sectionId) return;
      const targetHref = `#${sectionId}`;
      for (const link of navLinks) {
        link.classList.toggle('is-active', link.getAttribute('href') === targetHref);
      }
    }

    function revealAllPending() {
      for (const el of revealEls) {
        el.style.setProperty('--stagger-delay', '0ms');
        el.classList.add('is-visible');
        if (revealObserver) {
          revealObserver.unobserve(el);
        }
      }
    }

    function setupMotionReveals() {
      if (isReducedMotion() || !('IntersectionObserver' in window)) {
        root.classList.remove('js-motion');
        revealAllPending();
        return;
      }

      root.classList.add('js-motion');

      const pendingEls = [];
      const viewportLimit = window.innerHeight * 0.96;

      for (const el of revealEls) {
        const rect = el.getBoundingClientRect();
        if (rect.top <= viewportLimit) {
          el.style.setProperty('--stagger-delay', '0ms');
          el.classList.add('is-visible');
        } else {
          pendingEls.push(el);
        }
      }

      if (pendingEls.length === 0) return;

      revealObserver = new IntersectionObserver(
        (entries) => {
          const parentCounters = new WeakMap();

          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const el = entry.target;
            const parent = el.parentElement || document.body;
            const idx = parentCounters.get(parent) || 0;
            parentCounters.set(parent, idx + 1);

            const delay = Math.min(idx * REVEAL_STAGGER_STEP_MS, REVEAL_STAGGER_MAX_MS);
            el.style.setProperty('--stagger-delay', `${delay}ms`);
            el.classList.add('is-visible');
            revealObserver.unobserve(el);
          }
        },
        {
          rootMargin: '0px 0px -24px 0px',
          threshold: 0.01,
        }
      );

      for (const el of pendingEls) {
        revealObserver.observe(el);
      }
    }

    function setupBlueprintCanvas() {
      if (!gridCanvas) return null;
      const ctx = gridCanvas.getContext('2d');
      if (!ctx) return null;

      const GRID = 48;
      const MAJOR = 144;
      const PULSE_COUNT = 12;
      const POINTER_RADIUS = 240;
      const CROSSHAIR_ARM = 5;

      let width = 0;
      let height = 0;
      let dpr = 1;
      let rafId = null;

      const targetPointer = { x: -9999, y: -9999, active: false };
      const pointer = { x: -9999, y: -9999, alpha: 0 };
      const pulses = [];

      function getPalette() {
        const isDark = root.dataset.theme === 'dark';
        if (isDark) {
          return {
            minorGrid: 'rgba(236, 234, 228, 0.048)',
            crosshair: 'rgba(96, 165, 250, 0.22)',
            pulseRgb: '96, 165, 250',
            pulseAlpha: 0.65,
            glowRgb: '96, 165, 250',
          };
        }
        return {
          minorGrid: 'rgba(20, 22, 25, 0.055)',
          crosshair: 'rgba(29, 78, 216, 0.22)',
          pulseRgb: '29, 78, 216',
          pulseAlpha: 0.62,
          glowRgb: '29, 78, 216',
        };
      }

      function createPulse() {
        const horizontal = Math.random() < 0.5;
        const maxCols = Math.max(2, Math.floor(width / GRID));
        const maxRows = Math.max(2, Math.floor(height / GRID));
        const speed = 1.2 + Math.random() * 1.0;
        const length = 85 + Math.random() * 55;

        if (horizontal) {
          const dir = Math.random() < 0.5 ? 1 : -1;
          return {
            x: Math.random() * width,
            y: Math.floor(Math.random() * maxRows) * GRID,
            dx: dir,
            dy: 0,
            speed,
            length,
            corner: null,
          };
        }

        const dir = Math.random() < 0.5 ? 1 : -1;
        return {
          x: Math.floor(Math.random() * maxCols) * GRID,
          y: Math.random() * height,
          dx: 0,
          dy: dir,
          speed,
          length,
          corner: null,
        };
      }

      function ensurePulses() {
        while (pulses.length < PULSE_COUNT) {
          pulses.push(createPulse());
        }
      }

      function resizeCanvas() {
        width = window.innerWidth;
        height = window.innerHeight;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        gridCanvas.width = Math.max(1, Math.floor(width * dpr));
        gridCanvas.height = Math.max(1, Math.floor(height * dpr));
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ensurePulses();
      }

      function wrapPulse(p) {
        const maxCols = Math.max(2, Math.floor(width / GRID));
        const maxRows = Math.max(2, Math.floor(height / GRID));
        p.corner = null;

        if (p.dx > 0 && p.x - p.length > width) {
          p.x = 0;
          p.y = Math.floor(Math.random() * maxRows) * GRID;
        } else if (p.dx < 0 && p.x + p.length < 0) {
          p.x = width;
          p.y = Math.floor(Math.random() * maxRows) * GRID;
        } else if (p.dy > 0 && p.y - p.length > height) {
          p.y = 0;
          p.x = Math.floor(Math.random() * maxCols) * GRID;
        } else if (p.dy < 0 && p.y + p.length < 0) {
          p.y = height;
          p.x = Math.floor(Math.random() * maxCols) * GRID;
        }
      }

      function advancePulse(p) {
        const prevX = p.x;
        const prevY = p.y;
        p.x += p.dx * p.speed;
        p.y += p.dy * p.speed;

        if (p.dx > 0) {
          const node = Math.floor(p.x / MAJOR) * MAJOR;
          if (node > prevX && node <= p.x && node > 0 && node < width && Math.random() < 0.25) {
            p.corner = { x: node, y: p.y, prevDx: p.dx, prevDy: p.dy };
            p.x = node;
            p.dx = 0;
            p.dy = Math.random() < 0.5 ? 1 : -1;
          }
        } else if (p.dx < 0) {
          const node = Math.ceil(p.x / MAJOR) * MAJOR;
          if (node < prevX && node >= p.x && node > 0 && node < width && Math.random() < 0.25) {
            p.corner = { x: node, y: p.y, prevDx: p.dx, prevDy: p.dy };
            p.x = node;
            p.dx = 0;
            p.dy = Math.random() < 0.5 ? 1 : -1;
          }
        } else if (p.dy > 0) {
          const node = Math.floor(p.y / MAJOR) * MAJOR;
          if (node > prevY && node <= p.y && node > 0 && node < height && Math.random() < 0.25) {
            p.corner = { x: p.x, y: node, prevDx: p.dx, prevDy: p.dy };
            p.y = node;
            p.dy = 0;
            p.dx = Math.random() < 0.5 ? 1 : -1;
          }
        } else if (p.dy < 0) {
          const node = Math.ceil(p.y / MAJOR) * MAJOR;
          if (node < prevY && node >= p.y && node > 0 && node < height && Math.random() < 0.25) {
            p.corner = { x: p.x, y: node, prevDx: p.dx, prevDy: p.dy };
            p.y = node;
            p.dy = 0;
            p.dx = Math.random() < 0.5 ? 1 : -1;
          }
        }

        if (p.corner) {
          const distSinceCorner = Math.abs(p.x - p.corner.x) + Math.abs(p.y - p.corner.y);
          if (distSinceCorner >= p.length) {
            p.corner = null;
          }
        }

        wrapPulse(p);
      }

      function drawFrame(animatePulses) {
        const palette = getPalette();
        ctx.clearRect(0, 0, width, height);

        // 1. Minor 48px orthogonal grid
        ctx.beginPath();
        ctx.strokeStyle = palette.minorGrid;
        ctx.lineWidth = 1;
        for (let x = 0; x <= width; x += GRID) {
          const px = x + 0.5;
          ctx.moveTo(px, 0);
          ctx.lineTo(px, height);
        }
        for (let y = 0; y <= height; y += GRID) {
          const py = y + 0.5;
          ctx.moveTo(0, py);
          ctx.lineTo(width, py);
        }
        ctx.stroke();

        // 2. Major 144px "+" crosshairs
        ctx.beginPath();
        ctx.strokeStyle = palette.crosshair;
        ctx.lineWidth = 1;
        for (let x = MAJOR; x < width; x += MAJOR) {
          for (let y = MAJOR; y < height; y += MAJOR) {
            const px = x + 0.5;
            const py = y + 0.5;
            ctx.moveTo(px - CROSSHAIR_ARM, py);
            ctx.lineTo(px + CROSSHAIR_ARM, py);
            ctx.moveTo(px, py - CROSSHAIR_ARM);
            ctx.lineTo(px, py + CROSSHAIR_ARM);
          }
        }
        ctx.stroke();

        // 3. Smooth lerped pointer grid illumination
        const targetAlpha = targetPointer.active && finePointerQuery.matches ? 1 : 0;
        if (targetPointer.active && pointer.x < -1000) {
          pointer.x = targetPointer.x;
          pointer.y = targetPointer.y;
        } else {
          pointer.x += (targetPointer.x - pointer.x) * 0.14;
          pointer.y += (targetPointer.y - pointer.y) * 0.14;
        }
        pointer.alpha += (targetAlpha - pointer.alpha) * 0.1;

        if (pointer.alpha > 0.01 && animatePulses) {
          const glowGrad = ctx.createRadialGradient(
            pointer.x,
            pointer.y,
            0,
            pointer.x,
            pointer.y,
            POINTER_RADIUS
          );
          glowGrad.addColorStop(0, `rgba(${palette.glowRgb}, ${(0.045 * pointer.alpha).toFixed(4)})`);
          glowGrad.addColorStop(1, `rgba(${palette.glowRgb}, 0)`);
          ctx.fillStyle = glowGrad;
          ctx.beginPath();
          ctx.arc(pointer.x, pointer.y, POINTER_RADIUS, 0, Math.PI * 2);
          ctx.fill();

          const startCol = Math.max(0, Math.floor((pointer.x - POINTER_RADIUS) / GRID) * GRID);
          const endCol = Math.min(width, Math.ceil((pointer.x + POINTER_RADIUS) / GRID) * GRID);
          const startRow = Math.max(0, Math.floor((pointer.y - POINTER_RADIUS) / GRID) * GRID);
          const endRow = Math.min(height, Math.ceil((pointer.y + POINTER_RADIUS) / GRID) * GRID);

          ctx.lineWidth = 1.1;
          for (let gx = startCol; gx <= endCol; gx += GRID) {
            for (let gy = startRow; gy <= endRow; gy += GRID) {
              const dist = Math.hypot(gx - pointer.x, gy - pointer.y);
              if (dist >= POINTER_RADIUS) continue;

              const falloff = Math.pow(1 - dist / POINTER_RADIUS, 1.5) * pointer.alpha;
              const alpha = 0.38 * falloff;
              if (alpha <= 0.01) continue;

              const isMajor = gx % MAJOR === 0 && gy % MAJOR === 0;
              const arm = isMajor ? CROSSHAIR_ARM : 3;
              const px = gx + 0.5;
              const py = gy + 0.5;

              ctx.strokeStyle = `rgba(${palette.glowRgb}, ${alpha.toFixed(3)})`;
              ctx.beginPath();
              ctx.moveTo(px - arm, py);
              ctx.lineTo(px + arm, py);
              ctx.moveTo(px, py - arm);
              ctx.lineTo(px, py + arm);
              ctx.stroke();
            }
          }
        }

        // 4. Orthogonal signal pulses
        if (animatePulses) {
          for (const p of pulses) {
            advancePulse(p);

            let tailX;
            let tailY;
            if (p.corner) {
              const distSinceCorner = Math.abs(p.x - p.corner.x) + Math.abs(p.y - p.corner.y);
              const rem = Math.max(0, p.length - distSinceCorner);
              tailX = p.corner.x - p.corner.prevDx * rem;
              tailY = p.corner.y - p.corner.prevDy * rem;
            } else {
              tailX = p.x - p.dx * p.length;
              tailY = p.y - p.dy * p.length;
            }

            const grad = ctx.createLinearGradient(tailX, tailY, p.x, p.y);
            grad.addColorStop(0, `rgba(${palette.pulseRgb}, 0)`);
            grad.addColorStop(1, `rgba(${palette.pulseRgb}, ${palette.pulseAlpha})`);

            ctx.strokeStyle = grad;
            ctx.lineWidth = 1.6;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(tailX, tailY);
            if (p.corner) {
              ctx.lineTo(p.corner.x, p.corner.y);
            }
            ctx.lineTo(p.x, p.y);
            ctx.stroke();

            ctx.fillStyle = `rgba(${palette.pulseRgb}, ${palette.pulseAlpha})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      function tick() {
        rafId = null;
        if (document.hidden || isReducedMotion()) return;
        drawFrame(true);
        rafId = window.requestAnimationFrame(tick);
      }

      function start() {
        if (isReducedMotion()) {
          stop();
          drawFrame(false);
          return;
        }
        if (document.hidden || rafId !== null) return;
        drawFrame(true);
        rafId = window.requestAnimationFrame(tick);
      }

      function stop() {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      }

      function redraw() {
        drawFrame(!isReducedMotion());
      }

      window.addEventListener(
        'pointermove',
        (event) => {
          if (!finePointerQuery.matches) return;
          targetPointer.x = event.clientX;
          targetPointer.y = event.clientY;
          targetPointer.active = true;
        },
        { passive: true }
      );

      window.addEventListener('pointerleave', () => {
        targetPointer.active = false;
      });

      window.addEventListener('blur', () => {
        targetPointer.active = false;
      });

      window.addEventListener(
        'resize',
        () => {
          resizeCanvas();
          if (isReducedMotion()) {
            drawFrame(false);
          }
        },
        { passive: true }
      );

      resizeCanvas();
      start();

      return { start, stop, redraw };
    }

    function setupPointerSpotlight() {
      const cardSelector = '.project-row, .sub-entry, .edu-row, .cert-row';
      let pendingCard = null;
      let pendingX = 0;
      let pendingY = 0;
      let spotlightRafPending = false;

      document.addEventListener(
        'pointermove',
        (event) => {
          if (!finePointerQuery.matches || isReducedMotion()) return;
          if (!(event.target instanceof Element)) return;
          const card = event.target.closest(cardSelector);
          if (!card) return;

          pendingCard = card;
          pendingX = event.clientX;
          pendingY = event.clientY;

          if (spotlightRafPending) return;
          spotlightRafPending = true;

          window.requestAnimationFrame(() => {
            spotlightRafPending = false;
            if (!pendingCard) return;
            const rect = pendingCard.getBoundingClientRect();
            const mx = pendingX - rect.left;
            const my = pendingY - rect.top;
            pendingCard.style.setProperty('--mx', `${mx.toFixed(1)}px`);
            pendingCard.style.setProperty('--my', `${my.toFixed(1)}px`);
          });
        },
        { passive: true }
      );
    }

    function setupSectionObserver() {
      const linkTargets = new Map();
      for (const link of navLinks) {
        const href = link.getAttribute('href') || '';
        if (href.startsWith('#') && href.length > 1) {
          linkTargets.set(href.slice(1), link);
        }
      }

      const sections = Array.from(document.querySelectorAll('main section[id]')).filter((sec) =>
        linkTargets.has(sec.id)
      );
      if (sections.length === 0) return;

      const visibleSections = new Map();

      function syncActiveFromScrollBounds() {
        if (window.scrollY <= 12) {
          setActiveNavLink(sections[0].id);
          return true;
        }
        const atBottom =
          window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
        if (atBottom) {
          setActiveNavLink(sections[sections.length - 1].id);
          revealAllPending();
          return true;
        }
        return false;
      }

      if ('IntersectionObserver' in window) {
        const observer = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (entry.isIntersecting) {
                visibleSections.set(entry.target.id, entry);
              } else {
                visibleSections.delete(entry.target.id);
              }
            }

            if (syncActiveFromScrollBounds()) return;

            if (visibleSections.size > 0) {
              let bestId = null;
              let bestTop = Infinity;
              for (const [id, entry] of visibleSections.entries()) {
                const top = Math.abs(entry.boundingClientRect.top - 96);
                if (top < bestTop) {
                  bestTop = top;
                  bestId = id;
                }
              }
              if (bestId) {
                setActiveNavLink(bestId);
              }
            }
          },
          {
            rootMargin: '-20% 0px -60% 0px',
            threshold: [0, 0.15, 0.35],
          }
        );

        for (const section of sections) {
          observer.observe(section);
        }
      }

      window.addEventListener(
        'scroll',
        () => {
          scheduleScrollUpdate();
          syncActiveFromScrollBounds();
        },
        { passive: true }
      );
    }

    if (langToggle) {
      langToggle.addEventListener('click', () => {
        const nextLang = currentLang === 'en' ? 'vi' : 'en';
        withViewTransition(() => {
          applyLanguage(nextLang);
          writeStorage(STORAGE_KEYS.lang, nextLang);
        });
      });
    }

    if (themeToggle) {
      themeToggle.addEventListener('click', () => {
        const nextTheme = currentTheme === 'light' ? 'dark' : 'light';
        withViewTransition(() => {
          applyTheme(nextTheme);
          writeStorage(STORAGE_KEYS.theme, nextTheme);
        });
      });
    }

    for (const btn of filterButtons) {
      btn.addEventListener('click', () => {
        const filterValue = btn.dataset.filter || 'all';
        withViewTransition(
          () => {
            applyFilter(filterValue, { revealMatched: true });
          },
          { animateRows: true }
        );
      });
    }

    if (copyEmailBtn) {
      copyEmailBtn.addEventListener('click', () => {
        void handleCopyEmail();
      });
    }

    if (mobileToggle && navMenu) {
      mobileToggle.addEventListener('click', () => {
        const nextOpen = !navMenu.classList.contains('is-open');
        setMobileMenuOpen(nextOpen);
      });

      for (const link of navLinks) {
        link.addEventListener('click', () => {
          setMobileMenuOpen(false);
          const href = link.getAttribute('href') || '';
          if (href.startsWith('#') && href.length > 1) {
            setActiveNavLink(href.slice(1));
          }
        });
      }

      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && navMenu.classList.contains('is-open')) {
          const focusInsideMenu = navMenu.contains(document.activeElement);
          setMobileMenuOpen(false);
          if (focusInsideMenu) {
            mobileToggle.focus();
          }
        }
      });

      document.addEventListener('click', (event) => {
        if (!navMenu.classList.contains('is-open')) return;
        const target = event.target;
        if (target instanceof Node && !navMenu.contains(target) && !mobileToggle.contains(target)) {
          setMobileMenuOpen(false);
        }
      });

      const desktopMedia = window.matchMedia('(min-width: 641px)');
      const handleMediaChange = (event) => {
        if (event.matches && navMenu.classList.contains('is-open')) {
          setMobileMenuOpen(false);
        }
      };
      if (typeof desktopMedia.addEventListener === 'function') {
        desktopMedia.addEventListener('change', handleMediaChange);
      }
    }

    if (typeof reducedMotionQuery.addEventListener === 'function') {
      reducedMotionQuery.addEventListener('change', (event) => {
        if (event.matches) {
          root.classList.remove('js-motion');
          revealAllPending();
          if (blueprintController) {
            blueprintController.stop();
            blueprintController.redraw();
          }
        } else {
          root.classList.add('js-motion');
          if (blueprintController) {
            blueprintController.start();
          }
        }
      });
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopClockTimer();
        if (blueprintController) {
          blueprintController.stop();
        }
      } else {
        updateLiveClock();
        startClockTimer();
        if (blueprintController) {
          blueprintController.start();
        }
      }
    });

    window.addEventListener('resize', scheduleScrollUpdate, { passive: true });

    applyFilter(activeFilter);
    applyTheme(currentTheme);
    applyLanguage(currentLang);
    blueprintController = setupBlueprintCanvas();
    setupMotionReveals();
    setupPointerSpotlight();
    setupSectionObserver();
    updateScrollMetrics();
    startClockTimer();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
