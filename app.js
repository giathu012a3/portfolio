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
    const dossierTrack = document.getElementById('dossier-track');
    const scrollStage = document.getElementById('scroll-stage');
    const revealEls = Array.from(document.querySelectorAll('[data-reveal]'));

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const finePointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)');

    let currentLang = resolveInitialSetting('lang', STORAGE_KEYS.lang, VALID_LANGS, 'en');
    let currentTheme = resolveInitialSetting('theme', STORAGE_KEYS.theme, VALID_THEMES, 'light');
    let toastTimer = null;
    let copyIconTimer = null;
    let clockIntervalId = null;
    let activeToastState = null;
    let lastAnnouncement = '';
    let revealObserver = null;
    let scrollStoryController = null;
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
      if (scrollStoryController) {
        scrollStoryController.sync();
      }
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
      copyToast.classList.toggle('is-error', state === 'error');

      window.requestAnimationFrame(() => {
        if (activeToastState === state) {
          copyToast.textContent = message;
        }
      });

      toastTimer = window.setTimeout(() => {
        activeToastState = null;
        copyToast.textContent = '';
        copyToast.classList.remove('is-error');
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

    function setupScrollStory() {
      if (!scrollStage || !dossierTrack) return null;

      const stageSpout = document.getElementById('stage-spout');
      const stageVessel = document.getElementById('stage-vessel');
      const stageCartridge = document.getElementById('stage-cartridge');
      const pourStream = document.getElementById('pour-stream');
      const liquidGroup = document.getElementById('liquid-group');
      const liquidBubbles = document.getElementById('liquid-bubbles');
      const vesselLid = document.getElementById('vessel-lid');
      const cableLeft = document.getElementById('cable-left');
      const cableRight = document.getElementById('cable-right');
      const nodeDb = document.getElementById('node-db');
      const nodeWeb = document.getElementById('node-web');
      const led1 = document.getElementById('led-1');
      const led2 = document.getElementById('led-2');
      const led3 = document.getElementById('led-3');
      const steamWaves = document.getElementById('steam-waves');
      const stageReadyPill = document.getElementById('stage-ready-pill');

      const params = new URLSearchParams(window.location.search);
      const forceNoMotion = params.get('nomotion') === '1';

      for (const el of [stageVessel, stageCartridge, nodeDb, nodeWeb, stageReadyPill]) {
        if (el) {
          el.style.transformBox = 'fill-box';
          el.style.transformOrigin = 'center';
        }
      }

      function clamp01(value) {
        return value < 0 ? 0 : value > 1 ? 1 : value;
      }

      function smoothstep(t) {
        const c = clamp01(t);
        return c * c * (3 - 2 * c);
      }

      function seg(p, a, b) {
        return smoothstep((p - a) / (b - a));
      }

      function fmtOpacity(value) {
        if (value <= 0.001) return '0';
        if (value >= 0.999) return '1';
        return value.toFixed(3);
      }

      const STAGE_MIN_WIDTH = 1024;
      let targetP = 0;
      let currP = 0;
      let rafId = null;

      function computeTargetProgress() {
        if (!dossierTrack || window.innerWidth < STAGE_MIN_WIDTH || window.scrollY <= 60) return 0;
        const trackTopDoc = dossierTrack.getBoundingClientRect().top + window.scrollY;
        const startScroll = Math.max(80, trackTopDoc - window.innerHeight * 0.45);
        const maxScroll = Math.max(
          startScroll + 1,
          document.documentElement.scrollHeight - window.innerHeight - 30
        );
        return clamp01((window.scrollY - startScroll) / (maxScroll - startScroll));
      }

      function renderStory(p) {
        // Step 1 (0.02..0.16): Vessel materializes first
        const vesselT = seg(p, 0.02, 0.16);
        if (stageVessel) {
          const vesselY = 22 * (1 - vesselT);
          const vesselScale = 0.96 + 0.04 * vesselT;
          stageVessel.style.opacity = fmtOpacity(vesselT);
          stageVessel.style.transform = `translateY(${vesselY.toFixed(2)}px) scale(${vesselScale.toFixed(3)})`;
        }

        // Step 2 (0.13..0.32): Cartridge appears & drops into vessel
        const cartFade = seg(p, 0.13, 0.19);
        const cartDrop = seg(p, 0.13, 0.32);
        if (stageCartridge) {
          const cartY = -90 * (1 - cartDrop);
          const cartRot = -5 * (1 - cartDrop);
          stageCartridge.style.opacity = fmtOpacity(cartFade);
          stageCartridge.style.transform = `translateY(${cartY.toFixed(2)}px) rotate(${cartRot.toFixed(2)}deg)`;
        }

        // Step 3 (0.30..0.58): Spout glides in, pours stream & fills liquid
        const spoutIn = seg(p, 0.30, 0.36);
        const spoutOut = 1 - seg(p, 0.53, 0.59);
        const spoutVis = clamp01(p < 0.36 ? spoutIn : p <= 0.53 ? 1 : spoutOut);
        const spoutOpacity = fmtOpacity(spoutVis);

        if (stageSpout) {
          const spoutY = -10 * (1 - spoutVis);
          stageSpout.style.transform = `translateY(${spoutY.toFixed(2)}px)`;
          stageSpout.style.opacity = spoutOpacity;
        }

        if (pourStream) {
          pourStream.style.opacity = spoutOpacity;
          pourStream.style.strokeDashoffset = (-p * 180).toFixed(2);
        }

        const t3 = seg(p, 0.31, 0.57);
        if (liquidGroup) {
          const liqY = 64 * (1 - t3);
          liquidGroup.style.transform = `translateY(${liqY.toFixed(2)}px)`;
        }
        if (liquidBubbles) {
          const bubbleY = 10 * (1 - t3) - 4 * t3;
          liquidBubbles.style.transform = `translateY(${bubbleY.toFixed(2)}px)`;
          liquidBubbles.style.opacity = fmtOpacity(t3);
        }

        // Step 4 (0.57..0.82): Lid seals, LEDs light, DB/WEB cables connect
        const lidT = seg(p, 0.57, 0.70);
        if (vesselLid) {
          const lidY = -36 * (1 - lidT);
          vesselLid.style.transform = `translateY(${lidY.toFixed(2)}px)`;
          vesselLid.style.opacity = fmtOpacity(lidT);
        }

        const cableT = seg(p, 0.64, 0.78);
        const cableDash = ((1 - cableT) * 100).toFixed(2);
        const cableOpacity = cableT > 0.01 ? '1' : '0';
        for (const cable of [cableLeft, cableRight]) {
          if (!cable) continue;
          cable.style.strokeDasharray = '100';
          cable.style.strokeDashoffset = cableDash;
          cable.style.opacity = cableOpacity;
        }

        const nodeT = seg(p, 0.71, 0.82);
        const nodeScale = 0.88 + 0.12 * nodeT;
        for (const node of [nodeDb, nodeWeb]) {
          if (!node) continue;
          node.style.transform = `scale(${nodeScale.toFixed(3)})`;
          node.style.opacity = fmtOpacity(nodeT);
        }

        const ledThresholds = [
          [led1, seg(p, 0.62, 0.68)],
          [led2, seg(p, 0.68, 0.74)],
          [led3, seg(p, 0.74, 0.80)],
        ];
        for (const [led, t] of ledThresholds) {
          if (!led) continue;
          led.classList.toggle('is-lit', t >= 0.5);
          led.style.opacity = (0.28 + 0.72 * t).toFixed(3);
        }

        // Step 5 (0.80..1.00): Signal waves & checkmark badge
        const t5 = seg(p, 0.80, 1.0);
        if (steamWaves) {
          const steamY = 10 - 14 * t5;
          steamWaves.style.transform = `translateY(${steamY.toFixed(2)}px)`;
          steamWaves.style.opacity = fmtOpacity(0.85 * t5);
        }

        const pillT = seg(p, 0.84, 0.98);
        if (stageReadyPill) {
          const pillY = 6 * (1 - pillT);
          const pillScale = 0.94 + 0.06 * pillT;
          stageReadyPill.style.transform = `translateY(${pillY.toFixed(2)}px) scale(${pillScale.toFixed(3)})`;
          stageReadyPill.style.opacity = fmtOpacity(pillT);
        }
      }

      function tick() {
        rafId = null;
        if (document.hidden || !dossierTrack || window.innerWidth < STAGE_MIN_WIDTH) return;

        const diff = targetP - currP;
        if (forceNoMotion || isReducedMotion() || Math.abs(diff) <= 0.0004) {
          currP = targetP;
          renderStory(currP);
          return;
        }

        currP += diff * 0.14;
        renderStory(currP);
        rafId = window.requestAnimationFrame(tick);
      }

      function stop() {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      }

      function sync() {
        if (!dossierTrack || window.innerWidth < STAGE_MIN_WIDTH) {
          stop();
          return;
        }

        targetP = computeTargetProgress();

        if (forceNoMotion || isReducedMotion()) {
          stop();
          currP = targetP;
          renderStory(currP);
          return;
        }

        if (Math.abs(targetP - currP) <= 0.0004) {
          currP = targetP;
          renderStory(currP);
          return;
        }

        if (rafId === null && !document.hidden) {
          rafId = window.requestAnimationFrame(tick);
        }
      }

      currP = computeTargetProgress();
      targetP = currP;
      renderStory(currP);

      return { sync, stop };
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
          if (scrollStoryController) {
            scrollStoryController.sync();
          }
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

      const desktopMedia = window.matchMedia('(min-width: 901px)');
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
        } else {
          root.classList.add('js-motion');
        }
        if (scrollStoryController) {
          scrollStoryController.sync();
        }
      });
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopClockTimer();
        if (scrollStoryController) {
          scrollStoryController.stop();
        }
      } else {
        updateLiveClock();
        startClockTimer();
        if (scrollStoryController) {
          scrollStoryController.sync();
        }
      }
    });

    window.addEventListener(
      'resize',
      () => {
        scheduleScrollUpdate();
        if (scrollStoryController) {
          scrollStoryController.sync();
        }
      },
      { passive: true }
    );

    applyFilter('all');
    applyTheme(currentTheme);
    applyLanguage(currentLang);
    scrollStoryController = setupScrollStory();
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
