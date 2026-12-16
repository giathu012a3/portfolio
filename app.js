(() => {
  'use strict';

  const STORAGE_KEYS = {
    lang: 'portfolio-lang',
    theme: 'portfolio-theme',
  };
  const VALID_LANGS = new Set(['en', 'vi']);
  const VALID_THEMES = new Set(['light', 'dark']);

  function readStorage(key) {
    try { return window.localStorage.getItem(key); } catch { return null; }
  }

  function writeStorage(key, value) {
    try { window.localStorage.setItem(key, value); } catch {}
  }

  function clamp01(v) {
    return v < 0 ? 0 : (v > 1 ? 1 : v);
  }

  function remap(p, start, end) {
    return clamp01((p - start) / (end - start));
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function easeOutBack(t) {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  function formatHcmcTime() {
    try {
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(new Date());
    } catch {
      const now = new Date();
      const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
      const hcmc = new Date(utcMs + 7 * 3600000);
      return `${String(hcmc.getHours()).padStart(2, '0')}:${String(hcmc.getMinutes()).padStart(2, '0')}`;
    }
  }

  function legacyCopyText(text) {
    const prevFocus = document.activeElement;
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;inset-block-start:0;opacity:0;pointer-events:none;';
    document.body.append(area);
    area.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      area.remove();
      if (prevFocus && typeof prevFocus.focus === 'function') {
        prevFocus.focus({ preventScroll: true });
      }
    }
  }

  function init() {
    const root = document.documentElement;
    const siteHeader = document.querySelector('.site-header');
    const titleEl = document.querySelector('title[data-en][data-vi]');
    const langToggle = document.getElementById('lang-toggle');
    const themeToggle = document.getElementById('theme-toggle');
    const mobileToggle = document.getElementById('mobile-toggle');
    const navMenu = document.getElementById('nav-menu');
    const navLinks = Array.from(document.querySelectorAll('.nav-link'));
    const filterBar = document.getElementById('filter-bar');
    const filterThumb = document.getElementById('filter-thumb');
    const filterButtons = Array.from(document.querySelectorAll('.filter-btn[data-filter]'));
    const projectRows = Array.from(document.querySelectorAll('.project-row[data-category]'));
    const projectCountEl = document.getElementById('project-count');
    const copyEmailBtn = document.getElementById('copy-email-btn');
    const copyToast = document.getElementById('copy-toast');
    const liveClockEl = document.getElementById('live-clock');
    const revealEls = Array.from(document.querySelectorAll('[data-reveal]'));
    const dialogEl = document.getElementById('preview-dialog');
    const dialogImg = document.getElementById('dialog-img');
    const dialogMedia = dialogEl?.querySelector('.dialog-media');
    const dialogTitle = document.getElementById('dialog-title');
    const dialogRepoLink = document.getElementById('dialog-repo-link');
    const dialogZoomBtn = document.getElementById('dialog-zoom');
    const dialogCloseBtn = document.getElementById('dialog-close');
    const previewTriggers = Array.from(document.querySelectorAll('[data-lightbox-src]'));
    const flowToggleButtons = Array.from(document.querySelectorAll('[data-flow-toggle]'));
    const flowRunButtons = Array.from(document.querySelectorAll('[data-flow-run]'));

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const finePointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)');
    const systemDarkQuery = window.matchMedia('(prefers-color-scheme: dark)');

    let currentLang = VALID_LANGS.has(root.dataset.lang) ? root.dataset.lang : 'en';
    let currentTheme = VALID_THEMES.has(root.dataset.theme) ? root.dataset.theme : 'light';
    let toastTimer = null;
    let copyIconTimer = null;
    let activeToastState = null;

    function runViewTransition(fn) {
      if (typeof document.startViewTransition !== 'function' || reducedMotionQuery.matches) {
        fn();
        return;
      }
      try {
        const vt = document.startViewTransition(fn);
        vt?.ready?.catch(() => {});
        vt?.finished?.catch(() => {});
      } catch {
        fn();
      }
    }

    function updateClock() {
      if (!liveClockEl) return;
      const prefix = currentLang === 'vi' ? 'TP. HỒ CHÍ MINH · UTC+7' : 'HO CHI MINH CITY · UTC+7';
      liveClockEl.textContent = `${prefix} · ${formatHcmcTime()}`;
    }

    function positionFilterThumb() {
      if (!filterBar || !filterThumb) return;
      const activeBtn = filterBar.querySelector('.filter-btn.is-active');
      if (!activeBtn || window.innerWidth <= 720) {
        filterThumb.style.opacity = '0';
        return;
      }
      filterThumb.style.opacity = '1';
      filterThumb.style.width = `${activeBtn.offsetWidth}px`;
      filterThumb.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
    }

    const FLOW_DATA = {
      'the-zad': [
        {
          en: 'Cart stepper sends an async fetch request without reloading the storefront.',
          vi: 'Nút giỏ hàng gửi yêu cầu AJAX trực tiếp, không tải lại trang bán hàng.',
        },
        {
          en: 'Database transaction locks product rows with lockForUpdate to prevent overselling.',
          vi: 'Giao dịch CSDL khóa dòng sản phẩm bằng lockForUpdate để tránh bán âm tồn kho.',
        },
        {
          en: 'Server recalculates the VND order total and verifies payment via Stripe.js v3.',
          vi: 'Máy chủ tự tính lại tổng tiền VNĐ và xác thực thanh toán qua Stripe.js v3.',
        },
        {
          en: 'Order is saved atomically; core cart and checkout paths are verified by 53 PHPUnit tests.',
          vi: 'Lưu đơn hàng trọn vẹn trong một giao dịch; các luồng chính có 53 bài test PHPUnit kiểm chứng.',
        },
      ],
      'yii2-blog': [
        {
          en: 'Request passes Yii2 REST auth and 4-role permission checks before touching data.',
          vi: 'Yêu cầu đi qua lớp xác thực Yii2 REST và kiểm tra phân quyền 4 cấp trước khi xử lý.',
        },
        {
          en: 'Hot posts serve from Redis/file cache, cutting redundant MySQL lookups.',
          vi: 'Bài viết xem nhiều được trả từ cache Redis/File để giảm truy vấn lặp xuống MySQL.',
        },
        {
          en: 'Uploaded images stream to Cloudflare R2 object storage with public CDN URLs.',
          vi: 'Ảnh tải lên được lưu sang Cloudflare R2 để phục vụ nhẹ và ổn định hơn.',
        },
        {
          en: 'Cloudflare Workers AI generates a clean draft title and short summary for the post.',
          vi: 'Cloudflare Workers AI tự gợi ý tiêu đề gọn và đoạn tóm tắt cho bài viết.',
        },
      ],
    };
    const flowTimers = new Map();
    const flowActiveSteps = new Map();

    function stopFlowTimer(flowId) {
      const t = flowTimers.get(flowId);
      if (t) {
        window.clearInterval(t);
        flowTimers.delete(flowId);
      }
    }

    function setFlowStep(flowId, stepIdx) {
      const panel = document.querySelector(`.flow-panel[data-flow-id="${flowId}"]`);
      const steps = FLOW_DATA[flowId];
      if (!panel || !steps) return;
      const idx = Math.max(0, Math.min(steps.length - 1, stepIdx));
      flowActiveSteps.set(flowId, idx);

      const nodes = Array.from(panel.querySelectorAll('.flow-node'));
      const arrows = Array.from(panel.querySelectorAll('.flow-arrow'));
      nodes.forEach((node, nIdx) => {
        node.classList.toggle('is-active', nIdx === idx);
        node.classList.toggle('is-done', nIdx < idx);
      });
      arrows.forEach((arrow, aIdx) => {
        arrow.classList.toggle('is-lit', aIdx < idx);
      });

      const statusEl = panel.querySelector(`[data-flow-status="${flowId}"]`);
      if (statusEl) {
        statusEl.textContent = currentLang === 'vi' ? steps[idx].vi : steps[idx].en;
      }
    }

    function runFlowDemo(flowId) {
      const steps = FLOW_DATA[flowId];
      if (!steps) return;
      stopFlowTimer(flowId);
      let cur = 0;
      setFlowStep(flowId, 0);
      if (reducedMotionQuery.matches) return;
      const timer = window.setInterval(() => {
        cur += 1;
        if (cur >= steps.length) {
          stopFlowTimer(flowId);
          return;
        }
        setFlowStep(flowId, cur);
      }, 850);
      flowTimers.set(flowId, timer);
    }

    function syncFlowsLang() {
      flowToggleButtons.forEach((btn) => {
        const expanded = btn.getAttribute('aria-expanded') === 'true';
        const span = btn.querySelector('span');
        if (!span) return;
        if (expanded) {
          span.textContent = currentLang === 'vi' ? 'Ẩn luồng' : 'Hide flow';
        } else {
          span.textContent = currentLang === 'vi' ? 'Xem luồng' : 'View flow';
        }
      });
      flowActiveSteps.forEach((stepIdx, flowId) => {
        setFlowStep(flowId, stepIdx);
      });
    }

    function updateLang(lang) {
      currentLang = VALID_LANGS.has(lang) ? lang : 'en';
      root.dataset.lang = currentLang;
      root.lang = currentLang;
      writeStorage(STORAGE_KEYS.lang, currentLang);

      if (titleEl) {
        document.title = currentLang === 'vi' ? titleEl.dataset.vi : titleEl.dataset.en;
      }

      document.querySelectorAll('[data-en][data-vi]').forEach((el) => {
        if (el === titleEl) return;
        const nextText = currentLang === 'vi' ? el.dataset.vi : el.dataset.en;
        if (nextText) el.textContent = nextText;
      });

      document.querySelectorAll('[data-en-label][data-vi-label]').forEach((el) => {
        el.setAttribute('aria-label', currentLang === 'vi' ? el.dataset.viLabel : el.dataset.enLabel);
      });

      if (activeToastState && copyToast) {
        const key = activeToastState === 'copied'
          ? (currentLang === 'vi' ? 'viCopied' : 'enCopied')
          : (currentLang === 'vi' ? 'viError' : 'enError');
        copyToast.textContent = copyToast.dataset[key] || '';
      }

      updateClock();
      syncFlowsLang();
      syncZoomLabel();
      window.requestAnimationFrame(positionFilterThumb);
    }

    function updateTheme(theme, { persist = true } = {}) {
      currentTheme = VALID_THEMES.has(theme) ? theme : 'light';
      root.dataset.theme = currentTheme;
      if (persist) writeStorage(STORAGE_KEYS.theme, currentTheme);
      if (themeToggle) themeToggle.setAttribute('aria-pressed', String(currentTheme === 'dark'));
    }

    function setMobileMenu(open) {
      if (!mobileToggle || !navMenu) return;
      mobileToggle.setAttribute('aria-expanded', String(open));
      navMenu.classList.toggle('is-open', open);
    }

    function updateProjectCount(visibleCount) {
      if (!projectCountEl) return;
      const total = Number(projectCountEl.dataset.total) || projectRows.length;
      projectCountEl.dataset.en = `${visibleCount} / ${total} projects`;
      projectCountEl.dataset.vi = `${visibleCount} / ${total} dự án`;
      projectCountEl.textContent = currentLang === 'vi' ? projectCountEl.dataset.vi : projectCountEl.dataset.en;
    }

    function applyFilter(filterValue) {
      let visibleCount = 0;
      for (const row of projectRows) {
        const categories = (row.dataset.category || '').trim().split(/\s+/);
        const matches = filterValue === 'all' || categories.includes(filterValue);
        row.hidden = !matches;
        row.classList.toggle('is-hidden', !matches);
        if (matches) {
          visibleCount += 1;
          row.classList.add('is-visible');
        }
      }
      for (const btn of filterButtons) {
        const selected = btn.dataset.filter === filterValue;
        btn.classList.toggle('is-active', selected);
        btn.setAttribute('aria-pressed', String(selected));
      }
      updateProjectCount(visibleCount);
      positionFilterThumb();
      brewController.requestFrame();
    }

    // =========================================================================
    // 5-Act Cup-Noodles Scrollytelling Engine
    // =========================================================================
    const brewController = (() => {
      const els = {
        bowl: document.getElementById('brew-bowl'),
        lid: document.getElementById('brew-lid'),
        sealRing: document.getElementById('brew-seal-ring'),
        noodles: document.getElementById('brew-noodles'),
        topCode: document.getElementById('top-code'),
        topDb: document.getElementById('top-db'),
        topAi: document.getElementById('top-ai'),
        kettle: document.getElementById('brew-kettle'),
        stream: document.getElementById('brew-stream'),
        streamFlow: document.getElementById('stream-flow'),
        splash: document.getElementById('brew-splash'),
        broth: document.getElementById('brew-broth'),
        waveBack: document.getElementById('broth-wave-back'),
        waveFront: document.getElementById('broth-wave-front'),
        bubbles: Array.from(document.querySelectorAll('#broth-bubbles circle')),
        steam: document.getElementById('brew-steam'),
        steamPaths: Array.from(document.querySelectorAll('#brew-steam .steam-line')),
        circuitL: document.getElementById('circuit-l'),
        circuitR: document.getElementById('circuit-r'),
        nodeBackend: document.getElementById('node-backend'),
        nodeShip: document.getElementById('node-ship'),
        readyBadge: document.getElementById('brew-ready-badge'),
        led1: document.getElementById('brew-led-1'),
        led2: document.getElementById('brew-led-2'),
        led3: document.getElementById('brew-led-3'),
      };

      let targetP = 0;
      let smoothP = 0;
      let rafId = null;

      function getScrollProgress() {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        return max > 0 ? clamp01(window.scrollY / max) : 0;
      }

      function render(p, timeSec) {
        if (!els.bowl) return;

        // Ambient gentle oscillation when active
        const alive = !reducedMotionQuery.matches;

        // Act 1 (0.00 - 0.16): Bowl settles in & lid opens up
        const act1 = easeOutCubic(remap(p, 0.0, 0.14));
        const bowlY = (1 - act1) * 32;
        const bowlScale = 0.94 + act1 * 0.06;
        els.bowl.style.transform = `translateY(${bowlY.toFixed(1)}px) scale(${bowlScale.toFixed(3)})`;
        els.bowl.style.transformOrigin = '300px 330px';

        // Lid lifts in Act 1, stays lifted through Act 3, then closes down in Act 4 (0.64 - 0.80)
        const lidOpen = easeOutCubic(remap(p, 0.02, 0.18));
        const lidClose = easeOutCubic(remap(p, 0.64, 0.80));
        const lidLift = lidOpen * (1 - lidClose);
        const lidY = -74 * lidLift;
        const lidRot = -5.5 * lidLift;
        els.lid.style.transform = `translateY(${lidY.toFixed(1)}px) rotate(${lidRot.toFixed(2)}deg)`;
        els.lid.style.transformOrigin = '300px 226px';
        els.sealRing.style.opacity = lidClose > 0.85 ? ((lidClose - 0.85) / 0.15).toFixed(2) : '0';

        // Act 2 (0.14 - 0.42): Wavy Noodles + Staggered Toppings drop into bowl
        const noodleDrop = easeOutBack(remap(p, 0.14, 0.30));
        const noodleY = (1 - noodleDrop) * -210;
        const noodleTilt = (1 - clamp01(remap(p, 0.14, 0.30))) * -7;
        // Subtle buoyancy lift in broth (Act 3+)
        const brothFill = easeOutCubic(remap(p, 0.40, 0.66));
        const floatBob = alive && brothFill > 0.2 ? Math.sin(timeSec * 2.1) * 2.5 : 0;
        const noodleFloatY = noodleY - brothFill * 8 + floatBob;
        els.noodles.style.opacity = clamp01(remap(p, 0.13, 0.22)).toFixed(2);
        els.noodles.style.transform = `translateY(${noodleFloatY.toFixed(1)}px) rotate(${noodleTilt.toFixed(2)}deg)`;
        els.noodles.style.transformOrigin = '300px 338px';

        const topConfigs = [
          { el: els.topCode, s: 0.22, e: 0.36, tilt: -10 },
          { el: els.topDb, s: 0.26, e: 0.40, tilt: 7 },
          { el: els.topAi, s: 0.30, e: 0.44, tilt: -8 },
        ];
        topConfigs.forEach(({ el, s, e, tilt }, idx) => {
          if (!el) return;
          const t = easeOutBack(remap(p, s, e));
          const dropY = (1 - t) * -200 - brothFill * 11 + (alive && brothFill > 0.2 ? Math.sin(timeSec * 2.4 + idx) * 2.2 : 0);
          const rot = (1 - clamp01(remap(p, s, e))) * tilt;
          el.style.opacity = clamp01(remap(p, s - 0.01, s + 0.07)).toFixed(2);
          el.style.transform = `translateY(${dropY.toFixed(1)}px) rotate(${rot.toFixed(2)}deg)`;
          el.style.transformOrigin = '300px 290px';
        });

        // Act 3 (0.38 - 0.68): Kettle glides in, Stream pours, Dual Waves rise + Bubbles
        const kettleIn = easeOutCubic(remap(p, 0.37, 0.46));
        const kettleOut = easeOutCubic(remap(p, 0.63, 0.72));
        const kettleVis = kettleIn * (1 - kettleOut);
        const kettleY = (1 - kettleVis) * -75;
        const kettleTilt = kettleVis * -12;
        els.kettle.style.opacity = kettleVis.toFixed(2);
        els.kettle.style.transform = `translateY(${kettleY.toFixed(1)}px) rotate(${kettleTilt.toFixed(2)}deg)`;
        els.kettle.style.transformOrigin = '370px 55px';

        const streamOn = easeOutCubic(remap(p, 0.42, 0.48)) * (1 - easeOutCubic(remap(p, 0.62, 0.68)));
        els.stream.style.opacity = streamOn.toFixed(2);
        if (els.streamFlow && alive && streamOn > 0.05) {
          els.streamFlow.style.strokeDashoffset = `${-(timeSec * 90) % 24}`;
        }
        if (els.splash) {
          const splashPop = alive && streamOn > 0.2 ? 0.85 + Math.abs(Math.sin(timeSec * 8)) * 0.35 : 1;
          els.splash.style.opacity = streamOn.toFixed(2);
          els.splash.style.transform = `scale(${splashPop.toFixed(2)})`;
          els.splash.style.transformOrigin = '300px 344px';
        }

        // Broth height rises inside #bowl-chamber-clip (translateY 150 -> 14)
        const brothY = 152 - brothFill * 138;
        els.broth.style.opacity = brothFill > 0.01 ? '1' : '0';
        els.broth.style.transform = `translateY(${brothY.toFixed(1)}px)`;
        if (alive && brothFill > 0.05) {
          const waveShift = Math.sin(timeSec * 2.2) * 18;
          if (els.waveFront) els.waveFront.style.transform = `translateX(${waveShift.toFixed(1)}px)`;
          if (els.waveBack) els.waveBack.style.transform = `translateX(${(-waveShift * 0.8).toFixed(1)}px)`;
          els.bubbles.forEach((b, i) => {
            const rise = ((timeSec * (18 + i * 3) + i * 11) % 34);
            b.style.transform = `translateY(${-rise.toFixed(1)}px)`;
            b.style.opacity = (1 - rise / 36).toFixed(2);
          });
        }

        // Act 4 (0.68 - 1.00): Steam Ribbons rise once lid closes & seals
        const steamVis = easeOutCubic(remap(p, 0.68, 0.84));
        els.steam.style.opacity = steamVis.toFixed(2);
        if (alive && steamVis > 0.05) {
          els.steamPaths.forEach((sp, i) => {
            const driftY = Math.sin(timeSec * 1.8 + i * 1.1) * 5 - 4;
            const driftX = Math.cos(timeSec * 1.5 + i * 0.9) * 3;
            sp.style.transform = `translate(${driftX.toFixed(1)}px, ${driftY.toFixed(1)}px)`;
          });
        }

        // Act 5 (0.82 - 1.00): Output Circuits Draw Out + Nodes & Ready Badge Glow
        const circuitDraw = easeOutCubic(remap(p, 0.80, 0.94));
        const nodesPop = easeOutBack(remap(p, 0.86, 0.98));
        if (els.circuitL) els.circuitL.style.strokeDashoffset = `${(1 - circuitDraw) * 100}`;
        if (els.circuitR) els.circuitR.style.strokeDashoffset = `${(1 - circuitDraw) * 100}`;

        if (els.nodeBackend) {
          els.nodeBackend.style.opacity = clamp01(remap(p, 0.86, 0.94)).toFixed(2);
          els.nodeBackend.style.transform = `scale(${(0.84 + nodesPop * 0.16).toFixed(3)})`;
          els.nodeBackend.style.transformOrigin = '121px 455px';
        }
        if (els.nodeShip) {
          els.nodeShip.style.opacity = clamp01(remap(p, 0.88, 0.96)).toFixed(2);
          els.nodeShip.style.transform = `scale(${(0.84 + nodesPop * 0.16).toFixed(3)})`;
          els.nodeShip.style.transformOrigin = '479px 455px';
        }
        if (els.readyBadge) {
          const badgeT = easeOutBack(remap(p, 0.88, 0.99));
          els.readyBadge.style.opacity = clamp01(remap(p, 0.88, 0.96)).toFixed(2);
          els.readyBadge.style.transform = `translateY(${((1 - badgeT) * 16).toFixed(1)}px) scale(${(0.75 + badgeT * 0.25).toFixed(3)})`;
          els.readyBadge.style.transformOrigin = '300px 146px';
        }

        // LED Progress Indicators
        els.led1?.classList.toggle('is-lit', p >= 0.05);
        els.led2?.classList.toggle('is-lit', p >= 0.38);
        els.led3?.classList.toggle('is-lit', p >= 0.82);
      }

      function tick(nowMs) {
        const diff = targetP - smoothP;
        smoothP += diff * 0.14;
        if (Math.abs(diff) < 0.0008) smoothP = targetP;

        render(smoothP, nowMs * 0.001);

        const activeOscillation = !reducedMotionQuery.matches && !document.hidden && smoothP > 0.36;
        if (Math.abs(targetP - smoothP) >= 0.0008 || activeOscillation) {
          rafId = window.requestAnimationFrame(tick);
        } else {
          rafId = null;
        }
      }

      function requestFrame() {
        targetP = getScrollProgress();
        if (reducedMotionQuery.matches) {
          smoothP = targetP;
          render(smoothP, 0);
          return;
        }
        if (!rafId) {
          rafId = window.requestAnimationFrame(tick);
        }
      }

      targetP = getScrollProgress();
      smoothP = targetP;
      render(smoothP, 0);
      if (!reducedMotionQuery.matches) requestFrame();

      return { requestFrame };
    })();

    // Scroll & Resize Synchronization
    function updateScrollState() {
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const pct = maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0;
      root.style.setProperty('--scroll-pct', pct.toFixed(4));
      if (siteHeader) siteHeader.classList.toggle('is-scrolled', window.scrollY > 8);
      brewController.requestFrame();
    }

    let scrollPending = false;
    window.addEventListener('scroll', () => {
      if (scrollPending) return;
      scrollPending = true;
      window.requestAnimationFrame(() => {
        scrollPending = false;
        updateScrollState();
      });
    }, { passive: true });

    window.addEventListener('resize', () => {
      positionFilterThumb();
      brewController.requestFrame();
    }, { passive: true });

    // Cursor-Tracked Spotlight on Fine Pointers
    if (finePointerQuery.matches && !reducedMotionQuery.matches) {
      document.querySelectorAll('[data-spotlight]').forEach((card) => {
        card.addEventListener('pointermove', (e) => {
          const rect = card.getBoundingClientRect();
          card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
          card.style.setProperty('--my', `${e.clientY - rect.top}px`);
        });
      });

      // Subtle 3D Tilt on Portrait Frame
      const tiltCard = document.querySelector('[data-tilt-card]');
      if (tiltCard) {
        const sheen = tiltCard.querySelector('.portrait-sheen');
        tiltCard.addEventListener('pointermove', (e) => {
          const rect = tiltCard.getBoundingClientRect();
          const px = (e.clientX - rect.left) / rect.width;
          const py = (e.clientY - rect.top) / rect.height;
          const rx = (0.5 - py) * 7;
          const ry = (px - 0.5) * 8;
          tiltCard.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
          if (sheen) {
            sheen.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
            sheen.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
            sheen.style.opacity = '1';
          }
        });
        tiltCard.addEventListener('pointerleave', () => {
          tiltCard.style.transform = '';
          if (sheen) sheen.style.opacity = '0';
        });
      }
    }

    // Language & Theme Controls
    if (langToggle) {
      langToggle.addEventListener('click', () => {
        runViewTransition(() => updateLang(currentLang === 'en' ? 'vi' : 'en'));
      });
    }

    if (themeToggle) {
      themeToggle.addEventListener('click', () => {
        runViewTransition(() => updateTheme(currentTheme === 'light' ? 'dark' : 'light'));
      });
    }

    systemDarkQuery.addEventListener('change', (e) => {
      if (!readStorage(STORAGE_KEYS.theme)) {
        updateTheme(e.matches ? 'dark' : 'light', { persist: false });
      }
    });

    // Mobile Menu
    if (mobileToggle && navMenu) {
      mobileToggle.addEventListener('click', () => {
        const isOpen = mobileToggle.getAttribute('aria-expanded') === 'true';
        setMobileMenu(!isOpen);
      });
      navLinks.forEach((link) => link.addEventListener('click', () => setMobileMenu(false)));
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMobileMenu(false); });
      document.addEventListener('click', (e) => { if (!siteHeader?.contains(e.target)) setMobileMenu(false); });
    }

    // Segmented Filter Buttons
    filterButtons.forEach((btn) => {
      btn.addEventListener('click', () => runViewTransition(() => applyFilter(btn.dataset.filter || 'all')));
    });

    // Copy Email Button
    if (copyEmailBtn && copyToast) {
      copyEmailBtn.addEventListener('click', async () => {
        const text = copyEmailBtn.dataset.copy || '';
        let ok = false;
        if (navigator.clipboard && window.isSecureContext) {
          try { await navigator.clipboard.writeText(text); ok = true; } catch { ok = legacyCopyText(text); }
        } else {
          ok = legacyCopyText(text);
        }

        activeToastState = ok ? 'copied' : 'error';
        copyToast.classList.toggle('is-error', !ok);
        copyToast.textContent = ok
          ? (currentLang === 'vi' ? copyToast.dataset.viCopied : copyToast.dataset.enCopied)
          : (currentLang === 'vi' ? copyToast.dataset.viError : copyToast.dataset.enError);

        if (ok) {
          copyEmailBtn.classList.add('is-copied');
          window.clearTimeout(copyIconTimer);
          copyIconTimer = window.setTimeout(() => copyEmailBtn.classList.remove('is-copied'), 2200);
        }
        window.clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => { activeToastState = null; copyToast.textContent = ''; }, 3000);
      });
    }

    // Native <dialog> Preview Modal + 2x Zoom
    function syncZoomLabel() {
      if (!dialogZoomBtn || !dialogMedia) return;
      const zoomed = dialogMedia.classList.contains('is-zoomed');
      dialogZoomBtn.setAttribute('aria-pressed', String(zoomed));
      const labelSpan = dialogZoomBtn.querySelector('span');
      if (labelSpan) {
        labelSpan.textContent = zoomed
          ? (currentLang === 'vi' ? 'Thu nhỏ' : 'Reset zoom')
          : (currentLang === 'vi' ? 'Phóng to 2x' : '2× zoom');
      }
    }

    function setDialogZoom(zoomed) {
      if (!dialogMedia) return;
      dialogMedia.classList.toggle('is-zoomed', zoomed);
      if (!zoomed) {
        dialogMedia.scrollTop = 0;
        dialogMedia.scrollLeft = 0;
      }
      syncZoomLabel();
    }

    if (dialogEl && dialogImg && dialogTitle) {
      previewTriggers.forEach((btn) => {
        btn.addEventListener('click', () => {
          setDialogZoom(false);
          dialogImg.src = btn.dataset.lightboxSrc || '';
          const titleText = currentLang === 'vi' ? btn.dataset.lightboxTitleVi : btn.dataset.lightboxTitleEn;
          dialogTitle.textContent = titleText || '';
          dialogImg.alt = titleText || 'Preview';
          if (dialogRepoLink && btn.dataset.lightboxUrl) dialogRepoLink.href = btn.dataset.lightboxUrl;
          if (typeof dialogEl.showModal === 'function') dialogEl.showModal();
        });
      });

      dialogZoomBtn?.addEventListener('click', () => setDialogZoom(!dialogMedia?.classList.contains('is-zoomed')));
      dialogImg.addEventListener('click', () => setDialogZoom(!dialogMedia?.classList.contains('is-zoomed')));
      dialogEl.addEventListener('close', () => setDialogZoom(false));
      dialogCloseBtn?.addEventListener('click', () => dialogEl.close());
      dialogEl.addEventListener('click', (e) => { if (e.target === dialogEl) dialogEl.close(); });
    }

    // Interactive Architecture Flow Toggles & Step Controls
    flowToggleButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const panelId = btn.dataset.flowToggle;
        const panel = panelId ? document.getElementById(panelId) : null;
        if (!panel) return;
        const flowId = panel.dataset.flowId;
        const willOpen = panel.hidden;
        panel.hidden = !willOpen;
        btn.setAttribute('aria-expanded', String(willOpen));
        const span = btn.querySelector('span');
        if (span) {
          span.textContent = willOpen
            ? (currentLang === 'vi' ? 'Ẩn luồng' : 'Hide flow')
            : (currentLang === 'vi' ? 'Xem luồng' : 'View flow');
        }
        if (willOpen && flowId) {
          runFlowDemo(flowId);
        } else if (flowId) {
          stopFlowTimer(flowId);
        }
      });
    });

    flowRunButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const flowId = btn.dataset.flowRun;
        if (flowId) runFlowDemo(flowId);
      });
    });

    document.querySelectorAll('.flow-panel .flow-node[data-step]').forEach((node) => {
      node.addEventListener('click', () => {
        const panel = node.closest('.flow-panel');
        const flowId = panel?.dataset.flowId;
        const stepIdx = Number(node.dataset.step);
        if (!flowId || Number.isNaN(stepIdx)) return;
        stopFlowTimer(flowId);
        setFlowStep(flowId, stepIdx);
      });
    });

    // Scrollspy
    const sections = navLinks.map((l) => document.querySelector(l.getAttribute('href'))).filter(Boolean);
    if ('IntersectionObserver' in window && sections.length > 0) {
      const navObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            const id = `#${entry.target.id}`;
            navLinks.forEach((link) => {
              const active = link.getAttribute('href') === id;
              link.classList.toggle('is-active', active);
              if (active) link.setAttribute('aria-current', 'page');
              else link.removeAttribute('aria-current');
            });
          });
        },
        { rootMargin: '-28% 0px -60% 0px', threshold: 0 }
      );
      sections.forEach((sec) => navObserver.observe(sec));
    }

    // Opt-in Reveal Animation
    if (!reducedMotionQuery.matches && 'IntersectionObserver' in window && revealEls.length > 0) {
      root.classList.add('js-motion');
      const revealObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-visible');
              revealObserver.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.08, rootMargin: '0px 0px -30px 0px' }
      );
      revealEls.forEach((el) => revealObserver.observe(el));
    }

    // Initial Sync
    updateTheme(currentTheme, { persist: false });
    updateLang(currentLang);
    updateScrollState();
    window.setTimeout(positionFilterThumb, 60);

    let clockId = window.setInterval(updateClock, 30000);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        window.clearInterval(clockId);
      } else {
        updateClock();
        brewController.requestFrame();
        clockId = window.setInterval(updateClock, 30000);
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
