(() => {
  'use strict';

  const STORAGE_KEYS = {
    lang: 'portfolio-lang',
    theme: 'portfolio-theme',
  };

  const VALID_LANGS = new Set(['en', 'vi']);
  const VALID_THEMES = new Set(['light', 'dark']);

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

  function init() {
    const root = document.documentElement;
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

    let currentLang = resolveInitialSetting('lang', STORAGE_KEYS.lang, VALID_LANGS, 'en');
    let currentTheme = resolveInitialSetting('theme', STORAGE_KEYS.theme, VALID_THEMES, 'light');
    let activeFilter = 'all';
    let toastTimer = null;
    let activeToastState = null;
    let lastAnnouncement = '';

    function updateProjectCount(visibleCount) {
      if (!projectCountEl) return;
      const total = Number(projectCountEl.dataset.total) || projectRows.length;
      const enText = `Showing ${visibleCount} of ${total}`;
      const viText = `Hiển thị ${visibleCount} / ${total}`;
      projectCountEl.dataset.en = enText;
      projectCountEl.dataset.vi = viText;
      projectCountEl.textContent = currentLang === 'vi' ? viText : enText;
    }

    function applyFilter(filterValue) {
      activeFilter = filterValue;
      let visibleCount = 0;

      for (const row of projectRows) {
        const categories = (row.dataset.category || '').trim().split(/\s+/).filter(Boolean);
        const matches = filterValue === 'all' || categories.includes(filterValue);
        row.classList.toggle('is-hidden', !matches);
        row.hidden = !matches;
        if (matches) {
          visibleCount += 1;
        }
      }

      for (const btn of filterButtons) {
        const isSelected = btn.dataset.filter === filterValue;
        btn.classList.toggle('is-active', isSelected);
        btn.setAttribute('aria-pressed', String(isSelected));
      }

      updateProjectCount(visibleCount);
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
        const translated = getToastMessage(activeToastState, currentLang) || '';
        copyToast.textContent = translated;
      }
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
      }, 3000);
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

      showCopyToast(copied ? 'copied' : 'error');
    }

    function setActiveNavLink(sectionId) {
      if (!sectionId) return;
      const targetHref = `#${sectionId}`;
      for (const link of navLinks) {
        link.classList.toggle('is-active', link.getAttribute('href') === targetHref);
      }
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
          syncActiveFromScrollBounds();
        },
        { passive: true }
      );
    }

    if (langToggle) {
      langToggle.addEventListener('click', () => {
        const nextLang = currentLang === 'en' ? 'vi' : 'en';
        applyLanguage(nextLang);
        writeStorage(STORAGE_KEYS.lang, nextLang);
      });
    }

    if (themeToggle) {
      themeToggle.addEventListener('click', () => {
        const nextTheme = currentTheme === 'light' ? 'dark' : 'light';
        applyTheme(nextTheme);
        writeStorage(STORAGE_KEYS.theme, nextTheme);
      });
    }

    for (const btn of filterButtons) {
      btn.addEventListener('click', () => {
        const filterValue = btn.dataset.filter || 'all';
        applyFilter(filterValue);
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

    applyFilter(activeFilter);
    applyTheme(currentTheme);
    applyLanguage(currentLang);
    setupSectionObserver();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
