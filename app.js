(() => {
  const root = document.documentElement;
  const VALID_LANGS = new Set(['vi', 'en']);
  const VALID_THEMES = new Set(['light', 'dark']);
  const STORAGE_KEYS = {
    lang: 'portfolio-lang',
    theme: 'portfolio-theme',
  };

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {}
  }

  const titleEl = document.querySelector('title[data-en][data-vi]');
  const langToggle = document.getElementById('lang-toggle');
  const themeToggle = document.getElementById('theme-toggle');
  const mobileToggle = document.getElementById('mobile-toggle');
  const navMenu = document.getElementById('nav-menu');
  const navLinks = Array.from(document.querySelectorAll('.nav-link'));
  const filterTabs = Array.from(document.querySelectorAll('.filter-tab'));
  const projectItems = Array.from(document.querySelectorAll('.project-item'));
  const projectCountEl = document.getElementById('project-count');
  const copyEmailBtn = document.getElementById('copy-email-btn');
  const copyToast = document.getElementById('copy-toast');
  const dialogEl = document.getElementById('preview-dialog');
  const dialogImg = document.getElementById('dialog-img');
  const dialogTitle = document.getElementById('dialog-title');
  const dialogRepoLink = document.getElementById('dialog-repo-link');
  const dialogCloseBtn = document.getElementById('dialog-close');
  const previewTriggers = Array.from(document.querySelectorAll('[data-lightbox-src]'));

  let currentLang = VALID_LANGS.has(root.dataset.lang) ? root.dataset.lang : 'vi';
  let currentTheme = VALID_THEMES.has(root.dataset.theme) ? root.dataset.theme : 'light';
  let toastTimer = null;
  let iconTimer = null;
  let toastState = null;
  let lastTrigger = null;

  function updateProjectCount(visibleCount) {
    if (!projectCountEl) return;
    const total = Number(projectCountEl.dataset.total) || projectItems.length;
    projectCountEl.dataset.en = `${visibleCount} / ${total} projects`;
    projectCountEl.dataset.vi = `${visibleCount} / ${total} dự án`;
    projectCountEl.textContent = currentLang === 'vi' ? projectCountEl.dataset.vi : projectCountEl.dataset.en;
  }

  function applyFilter(filterValue) {
    let visibleCount = 0;
    for (const item of projectItems) {
      const categories = (item.dataset.category || '').trim().split(/\s+/);
      const match = filterValue === 'all' || categories.includes(filterValue);
      item.hidden = !match;
      if (match) visibleCount += 1;
    }
    for (const tab of filterTabs) {
      const active = tab.dataset.filter === filterValue;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-pressed', String(active));
    }
    updateProjectCount(visibleCount);
  }

  function updateLang(lang) {
    currentLang = VALID_LANGS.has(lang) ? lang : 'vi';
    root.dataset.lang = currentLang;
    root.lang = currentLang;
    writeStorage(STORAGE_KEYS.lang, currentLang);

    if (titleEl) {
      document.title = currentLang === 'vi' ? titleEl.dataset.vi : titleEl.dataset.en;
    }

    document.querySelectorAll('[data-en][data-vi]').forEach((el) => {
      if (el === titleEl) return;
      const text = currentLang === 'vi' ? el.dataset.vi : el.dataset.en;
      if (text) el.textContent = text;
    });

    document.querySelectorAll('[data-en-label][data-vi-label]').forEach((el) => {
      const label = currentLang === 'vi' ? el.dataset.viLabel : el.dataset.enLabel;
      if (label) el.setAttribute('aria-label', label);
    });

    if (toastState && copyToast) {
      const key = toastState === 'copied'
        ? (currentLang === 'vi' ? 'viCopied' : 'enCopied')
        : (currentLang === 'vi' ? 'viError' : 'enError');
      copyToast.textContent = copyToast.dataset[key] || '';
    }
  }

  function updateTheme(theme, persist = true) {
    currentTheme = VALID_THEMES.has(theme) ? theme : 'light';
    root.dataset.theme = currentTheme;
    if (persist) writeStorage(STORAGE_KEYS.theme, currentTheme);
    if (themeToggle) {
      themeToggle.setAttribute('aria-pressed', String(currentTheme === 'dark'));
    }
  }

  function setMobileMenu(open) {
    if (!mobileToggle || !navMenu) return;
    mobileToggle.setAttribute('aria-expanded', String(open));
    navMenu.classList.toggle('is-open', open);
  }

  async function copyEmail() {
    const email = copyEmailBtn?.dataset.copy || 'nguyengiathu24052004@gmail.com';
    let ok = false;
    try {
      await navigator.clipboard.writeText(email);
      ok = true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = email;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }

    toastState = ok ? 'copied' : 'error';
    if (copyToast) {
      const key = ok
        ? (currentLang === 'vi' ? 'viCopied' : 'enCopied')
        : (currentLang === 'vi' ? 'viError' : 'enError');
      copyToast.textContent = copyToast.dataset[key] || '';
      copyToast.classList.toggle('is-error', !ok);
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => {
        copyToast.textContent = '';
        toastState = null;
      }, 3200);
    }

    if (copyEmailBtn && ok) {
      copyEmailBtn.classList.add('is-copied');
      window.clearTimeout(iconTimer);
      iconTimer = window.setTimeout(() => {
        copyEmailBtn.classList.remove('is-copied');
      }, 2000);
    }
  }

  function openPreview(trigger) {
    if (!dialogEl || !dialogImg || !dialogTitle || !dialogRepoLink) return;
    lastTrigger = trigger;
    const src = trigger.dataset.lightboxSrc;
    const url = trigger.dataset.lightboxUrl;
    const title = currentLang === 'vi'
      ? (trigger.dataset.lightboxTitleVi || trigger.dataset.lightboxTitleEn)
      : (trigger.dataset.lightboxTitleEn || trigger.dataset.lightboxTitleVi);
    if (src) dialogImg.src = src;
    if (url) dialogRepoLink.href = url;
    dialogTitle.textContent = title || '';
    if (typeof dialogEl.showModal === 'function') {
      dialogEl.showModal();
    } else {
      dialogEl.setAttribute('open', '');
    }
  }

  function closePreview() {
    if (!dialogEl) return;
    if (typeof dialogEl.close === 'function' && dialogEl.open) {
      dialogEl.close();
    } else {
      dialogEl.removeAttribute('open');
    }
    if (lastTrigger) {
      lastTrigger.focus();
      lastTrigger = null;
    }
  }

  // Event bindings
  if (langToggle) {
    langToggle.addEventListener('click', () => {
      updateLang(currentLang === 'vi' ? 'en' : 'vi');
    });
  }

  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      updateTheme(currentTheme === 'light' ? 'dark' : 'light', true);
    });
  }

  if (mobileToggle) {
    mobileToggle.addEventListener('click', () => {
      setMobileMenu(mobileToggle.getAttribute('aria-expanded') !== 'true');
    });
  }

  navLinks.forEach((link) => {
    link.addEventListener('click', () => setMobileMenu(false));
  });

  filterTabs.forEach((tab) => {
    tab.addEventListener('click', () => applyFilter(tab.dataset.filter || 'all'));
  });

  if (copyEmailBtn) {
    copyEmailBtn.addEventListener('click', copyEmail);
  }

  previewTriggers.forEach((trigger) => {
    trigger.addEventListener('click', () => openPreview(trigger));
  });

  if (dialogCloseBtn) {
    dialogCloseBtn.addEventListener('click', closePreview);
  }

  if (dialogEl) {
    dialogEl.addEventListener('click', (event) => {
      if (event.target === dialogEl) closePreview();
    });
    dialogEl.addEventListener('close', () => {
      if (lastTrigger) {
        lastTrigger.focus();
        lastTrigger = null;
      }
    });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && navMenu?.classList.contains('is-open')) {
      setMobileMenu(false);
    }
  });

  // Lightweight active nav indicator
  const sections = navLinks
    .map((link) => document.querySelector(link.getAttribute('href')))
    .filter(Boolean);

  if ('IntersectionObserver' in window && sections.length > 0) {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = `#${entry.target.id}`;
          navLinks.forEach((link) => {
            const active = link.getAttribute('href') === id;
            link.classList.toggle('is-active', active);
            if (active) {
              link.setAttribute('aria-current', 'page');
            } else {
              link.removeAttribute('aria-current');
            }
          });
        }
      },
      { rootMargin: '-30% 0px -60% 0px', threshold: 0 }
    );
    sections.forEach((sec) => observer.observe(sec));
  }

  // Initial sync
  updateTheme(currentTheme, false);
  updateLang(currentLang);
  applyFilter('all');
})();
