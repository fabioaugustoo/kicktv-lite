/* JavaScript ES5 puro para maxima compatibilidade com Samsung Tizen 2019-2021 (Chromium M63-M76) */
(function () {
  'use strict';

  var LANG_LABELS = {
    pt: 'Brasil (PT)',
    all: 'Global',
    es: 'Espanhol',
    en: 'Inglês',
    fr: 'Francês',
    de: 'Alemão',
    ar: 'Árabe',
    tr: 'Turco',
    ru: 'Russo',
    ja: 'Japonês'
  };

  var RECENT_KEY = 'kick_tv_recent_v1';
  var LANG_KEY = 'kick_tv_lang_v1';

  var state = {
    view: 'home',
    lang: loadSavedLang(),
    currentSlug: '',
    playerMode: 'hls', // 'hls' ou 'embed'
    hlsInstance: null,
    hudTimer: null,
    searchTimer: null,
    channelInfo: null,
    streamsLoaded: false,
    lastMouseX: -1,
    lastMouseY: -1
  };

  // Elementos DOM
  var homeView = document.getElementById('home-view');
  var playerView = document.getElementById('player-view');
  var brandLink = document.getElementById('brand-link');

  var searchForm = document.getElementById('search-form');
  var searchInput = document.getElementById('search-input');
  var searchDropdown = document.getElementById('search-dropdown');

  var recentSection = document.getElementById('recent-section');
  var recentList = document.getElementById('recent-list');
  var clearRecentBtn = document.getElementById('clear-recent-btn');

  var langTabs = document.getElementById('lang-tabs');
  var refreshBtn = document.getElementById('refresh-btn');
  var listHeading = document.getElementById('list-heading');
  var listMeta = document.getElementById('list-meta');
  var homeError = document.getElementById('home-error');
  var homeErrorText = document.getElementById('home-error-text');
  var homeRetryBtn = document.getElementById('home-retry-btn');
  var streamsGrid = document.getElementById('streams-grid');

  var videoStage = document.getElementById('video-stage');
  var hlsVideo = document.getElementById('hls-video');
  var embedStage = document.getElementById('embed-stage');
  var playerLoader = document.getElementById('player-loader');
  var loaderText = document.getElementById('loader-text');
  var autoplayOverlay = document.getElementById('autoplay-overlay');
  var autoplayBtn = document.getElementById('autoplay-btn');
  var playerError = document.getElementById('player-error');
  var errorTitle = document.getElementById('error-title');
  var errorDesc = document.getElementById('error-desc');
  var errRetryBtn = document.getElementById('err-retry-btn');
  var errEmbedBtn = document.getElementById('err-embed-btn');
  var errHomeBtn = document.getElementById('err-home-btn');

  var btnBack = document.getElementById('btn-back');
  var btnSwitch = document.getElementById('btn-switch');
  var btnMode = document.getElementById('btn-mode');
  var embedTopActions = document.getElementById('embed-top-actions');
  var btnBackEmbed = document.getElementById('btn-back-embed');
  var btnSwitchEmbed = document.getElementById('btn-switch-embed');
  var btnModeEmbed = document.getElementById('btn-mode-embed');
  var liveDot = document.getElementById('live-dot');
  var playerName = document.getElementById('player-name');
  var playerViewers = document.getElementById('player-viewers');
  var playerTitle = document.getElementById('player-title');

  var btnPlay = document.getElementById('btn-play');
  var btnLive = document.getElementById('btn-live');
  var btnQuality = document.getElementById('btn-quality');
  var qualityMenu = document.getElementById('quality-menu');
  var btnFullscreen = document.getElementById('btn-fullscreen');

  var switchModal = document.getElementById('switch-modal');
  var switchForm = document.getElementById('switch-form');
  var switchInput = document.getElementById('switch-input');
  var switchCancel = document.getElementById('switch-cancel');

  // ============ HELPERS ============

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatViewers(num) {
    var n = parseInt(num, 10) || 0;
    if (n >= 1000000) {
      return (n / 1000000).toFixed(1).replace('.', ',') + ' mi';
    }
    if (n >= 1000) {
      return (n / 1000).toFixed(1).replace('.', ',') + ' mil';
    }
    return String(n);
  }

  function sanitizeSlug(raw) {
    if (!raw) return '';
    var s = String(raw).trim();
    s = s.replace(/^https?:\/\/(www\.)?kick\.com\//i, '');
    s = s.replace(/^@+/, '');
    s = s.split(/[/?#]/)[0];
    s = s.replace(/[^a-zA-Z0-9_-]/g, '');
    return s.toLowerCase();
  }

  function addClass(el, cls) {
    if (!el) return;
    if ((' ' + el.className + ' ').indexOf(' ' + cls + ' ') === -1) {
      el.className = (el.className ? el.className + ' ' : '') + cls;
    }
  }

  function removeClass(el, cls) {
    if (!el) return;
    el.className = (' ' + el.className + ' ').replace(new RegExp(' ' + cls + ' ', 'g'), ' ').trim();
  }

  function hasClass(el, cls) {
    if (!el) return false;
    return (' ' + el.className + ' ').indexOf(' ' + cls + ' ') !== -1;
  }

  function getJson(url, onSuccess, onError) {
    var xhr = new XMLHttpRequest();
    xhr.open('GET', url, true);
    xhr.timeout = 10000;
    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4) return;
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          onSuccess(JSON.parse(xhr.responseText), xhr.status);
        } catch (e) {
          onError('Resposta inválida do servidor', xhr.status);
        }
      } else {
        var msg = 'Erro ' + xhr.status;
        try {
          var parsed = JSON.parse(xhr.responseText);
          if (parsed && parsed.error) msg = parsed.error;
        } catch (e) {}
        onError(msg, xhr.status);
      }
    };
    xhr.ontimeout = function () {
      onError('Tempo esgotado ao conectar', 0);
    };
    xhr.onerror = function () {
      onError('Falha de rede', 0);
    };
    xhr.send();
  }

  function loadSavedLang() {
    try {
      var saved = window.localStorage.getItem(LANG_KEY);
      if (saved && LANG_LABELS[saved]) return saved;
    } catch (e) {}
    return 'pt';
  }

  function saveLang(lang) {
    try {
      window.localStorage.setItem(LANG_KEY, lang);
    } catch (e) {}
  }

  function loadRecent() {
    try {
      var raw = window.localStorage.getItem(RECENT_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      if (Object.prototype.toString.call(arr) === '[object Array]') {
        return arr;
      }
    } catch (e) {}
    return [];
  }

  function addRecent(slug) {
    if (!slug) return;
    var list = loadRecent();
    var next = [slug];
    for (var i = 0; i < list.length; i++) {
      if (list[i] !== slug && next.length < 8) {
        next.push(list[i]);
      }
    }
    try {
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch (e) {}
    renderRecent();
  }

  function renderRecent() {
    var list = loadRecent();
    if (!list.length) {
      recentSection.className = 'section hidden';
      recentList.innerHTML = '';
      return;
    }
    recentSection.className = 'section';
    var html = '';
    for (var i = 0; i < list.length; i++) {
      var s = escapeHtml(list[i]);
      html += '<a href="/' + encodeURIComponent(list[i]) + '" class="recent-chip" data-slug="' + s + '">' + s + '</a>';
    }
    recentList.innerHTML = html;
  }

  // ============ CONTROLE DO CURSOR NO PLAYER ============

  function setCursorHidden(hide) {
    if (hide) {
      addClass(document.documentElement, 'cursor-hidden');
      document.body.style.cursor = 'none';
      hlsVideo.style.cursor = 'none';
      videoStage.style.cursor = 'none';
    } else {
      removeClass(document.documentElement, 'cursor-hidden');
      document.body.style.cursor = '';
      hlsVideo.style.cursor = '';
      videoStage.style.cursor = '';
    }
  }

  // ============ NAVEGACAO ESPACIAL POR SETAS (CONTROLE SAMSUNG) ============

  function isElementVisible(el) {
    if (!el || el.disabled) return false;
    var rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    var style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    return true;
  }

  function getActiveNavContainer() {
    if (state.view === 'player') {
      if (!hasClass(switchModal, 'hidden')) return switchModal;
      if (!hasClass(playerError, 'hidden')) return playerError;
      if (!hasClass(autoplayOverlay, 'hidden')) return autoplayOverlay;
      if (!hasClass(qualityMenu, 'hidden')) return qualityMenu;
      return playerView;
    }
    return homeView;
  }

  function getNavCandidates(container) {
    var all = container.querySelectorAll('a[href], button, input');
    var list = [];
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (isElementVisible(el)) {
        list.push(el);
      }
    }
    return list;
  }

  function scrollIntoViewComfortable(el) {
    try {
      var rect = el.getBoundingClientRect();
      var vh = window.innerHeight || document.documentElement.clientHeight;
      var pad = 90;
      if (rect.top < pad) {
        window.scrollBy(0, rect.top - pad);
      } else if (rect.bottom > vh - pad) {
        window.scrollBy(0, rect.bottom - (vh - pad));
      }
    } catch (e) {}
  }

  function moveSpatialFocus(direction) {
    var container = getActiveNavContainer();
    var candidates = getNavCandidates(container);
    if (!candidates.length) return false;

    var current = document.activeElement;
    var currentValid = current && container.contains(current) && isElementVisible(current);

    if (!currentValid) {
      var initial = candidates[0];
      if (state.view === 'player' && container === playerView && isElementVisible(btnPlay)) {
        initial = btnPlay;
      } else if (state.view === 'home' && isElementVisible(searchInput)) {
        initial = searchInput;
      }
      initial.focus();
      if (state.view === 'home') scrollIntoViewComfortable(initial);
      return true;
    }

    var curRect = current.getBoundingClientRect();
    var curCx = curRect.left + curRect.width / 2;
    var curCy = curRect.top + curRect.height / 2;

    var bestEl = null;
    var bestScore = Infinity;

    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      if (el === current) continue;

      var r = el.getBoundingClientRect();
      var cx = r.left + r.width / 2;
      var cy = r.top + r.height / 2;
      var dx = cx - curCx;
      var dy = cy - curCy;

      var primary = 0;
      var secondary = 0;

      if (direction === 'right') {
        if (dx <= 5) continue;
        primary = dx;
        secondary = Math.abs(dy);
        if (secondary > Math.max(curRect.height, r.height) * 1.4 && secondary > primary * 1.2) continue;
      } else if (direction === 'left') {
        if (dx >= -5) continue;
        primary = -dx;
        secondary = Math.abs(dy);
        if (secondary > Math.max(curRect.height, r.height) * 1.4 && secondary > primary * 1.2) continue;
      } else if (direction === 'down') {
        if (dy <= 5) continue;
        primary = dy;
        secondary = Math.abs(dx);
      } else if (direction === 'up') {
        if (dy >= -5) continue;
        primary = -dy;
        secondary = Math.abs(dx);
      }

      // Favorece elementos alinhados na direcao escolhida
      var score = primary + secondary * 2.4;
      if (score < bestScore) {
        bestScore = score;
        bestEl = el;
      }
    }

    if (bestEl) {
      bestEl.focus();
      if (state.view === 'home') {
        scrollIntoViewComfortable(bestEl);
      }
      return true;
    }
    return false;
  }

  // ============ ROTEAMENTO (/ e /<streamer>) ============

  function getSlugFromPath() {
    var p = window.location.pathname.replace(/^\/+|\/+$/g, '');
    if (!p) return '';
    return sanitizeSlug(p);
  }

  function navigateTo(path, replace) {
    if (window.history && window.history.pushState) {
      if (replace) {
        window.history.replaceState({}, '', path);
      } else {
        window.history.pushState({}, '', path);
      }
    } else {
      window.location.href = path;
      return;
    }
    handleRoute();
  }

  function handleRoute() {
    var slug = getSlugFromPath();
    if (slug) {
      openPlayer(slug);
    } else {
      openHome();
    }
  }

  // ============ TELA INICIAL ============

  function openHome() {
    teardownPlayer();
    exitFullscreenSafe();
    setCursorHidden(false);
    state.view = 'home';
    state.currentSlug = '';
    document.title = 'Kick TV — Player Leve';
    playerView.className = 'player-view hidden';
    homeView.className = 'view';
    renderRecent();
    updateLangButtons();
    if (!state.streamsLoaded) {
      loadLivestreams(state.lang);
    }
  }

  function updateLangButtons() {
    var btns = langTabs.getElementsByTagName('button');
    for (var i = 0; i < btns.length; i++) {
      var bLang = btns[i].getAttribute('data-lang');
      btns[i].className = bLang === state.lang ? 'lang-btn active' : 'lang-btn';
    }
    var label = LANG_LABELS[state.lang] || 'Brasil (PT)';
    listHeading.textContent = 'Ao vivo agora — ' + label;
  }

  function renderSkeletons() {
    var html = '';
    for (var i = 0; i < 8; i++) {
      html += '<div class="stream-col"><div class="skeleton-card">' +
        '<div class="skeleton-thumb"></div>' +
        '<div class="skeleton-lines">' +
        '<div class="skeleton-bar"></div>' +
        '<div class="skeleton-bar short"></div>' +
        '</div></div></div>';
    }
    streamsGrid.innerHTML = html;
  }

  function loadLivestreams(lang) {
    state.lang = lang;
    saveLang(lang);
    updateLangButtons();
    homeError.className = 'alert-box hidden';
    listMeta.textContent = 'Carregando...';
    renderSkeletons();

    getJson(
      '/api/livestreams?lang=' + encodeURIComponent(lang) + '&limit=24',
      function (data) {
        state.streamsLoaded = true;
        var streams = (data && data.streams) ? data.streams : [];
        if (!streams.length) {
          listMeta.textContent = '0 lives';
          streamsGrid.innerHTML = '<div style="padding:20px;color:#9aa7b8;">Nenhuma live encontrada neste filtro agora.</div>';
          return;
        }
        listMeta.textContent = streams.length + ' canais ordenados por viewers';
        var html = '';
        for (var i = 0; i < streams.length; i++) {
          var st = streams[i];
          var slug = escapeHtml(st.slug);
          var uname = escapeHtml(st.username || st.slug);
          var title = escapeHtml(st.title || 'Ao vivo na Kick');
          var cat = escapeHtml(st.category || 'Ao vivo');
          var viewers = formatViewers(st.viewers);
          var thumb = escapeHtml(st.thumb);

          html += '<div class="stream-col">' +
            '<a href="/' + encodeURIComponent(st.slug) + '" class="card" data-slug="' + slug + '">' +
              '<div class="thumb-wrap">' +
                (thumb ? '<img class="thumb-img" src="' + thumb + '" alt="' + uname + '" loading="lazy">' : '') +
                '<span class="badge-live">AO VIVO</span>' +
                '<span class="badge-viewers">' + viewers + ' assistindo</span>' +
              '</div>' +
              '<div class="card-body">' +
                '<div class="card-user">' + uname + '</div>' +
                '<div class="card-title">' + title + '</div>' +
                '<div class="card-cat">' + cat + '</div>' +
              '</div>' +
            '</a>' +
          '</div>';
        }
        streamsGrid.innerHTML = html;
      },
      function (errMsg) {
        listMeta.textContent = '';
        streamsGrid.innerHTML = '';
        homeErrorText.textContent = errMsg || 'Não foi possível carregar as lives agora.';
        homeError.className = 'alert-box';
      }
    );
  }

  // ============ BUSCA COM AUTOCOMPLETE ============

  function hideSearchDropdown() {
    searchDropdown.className = 'search-dropdown hidden';
    searchDropdown.innerHTML = '';
  }

  function runSearch(query) {
    var clean = query.trim();
    if (clean.length < 2) {
      hideSearchDropdown();
      return;
    }
    getJson(
      '/api/search?q=' + encodeURIComponent(clean),
      function (data) {
        if (searchInput.value.trim() !== clean) return;
        var list = (data && data.channels) ? data.channels : [];
        if (!list.length) {
          hideSearchDropdown();
          return;
        }
        var html = '';
        for (var i = 0; i < list.length; i++) {
          var c = list[i];
          var slug = escapeHtml(c.slug);
          var uname = escapeHtml(c.username || c.slug);
          var badge = c.isLive
            ? '<span class="search-badge-live">AO VIVO' + (c.viewers ? ' • ' + formatViewers(c.viewers) : '') + '</span>'
            : '<span class="search-badge-off">Offline</span>';
          html += '<a href="/' + encodeURIComponent(c.slug) + '" class="search-item" data-slug="' + slug + '">' +
            '<div><span class="search-item-name">' + uname + '</span><span class="search-item-slug">/' + slug + '</span></div>' +
            badge +
          '</a>';
        }
        searchDropdown.innerHTML = html;
        searchDropdown.className = 'search-dropdown';
      },
      function () {
        hideSearchDropdown();
      }
    );
  }

  // ============ PLAYER ============

  function teardownPlayer() {
    clearHudTimer();
    closeQualityMenu();
    closeSwitchModal();
    setCursorHidden(false);

    if (state.hlsInstance) {
      try {
        state.hlsInstance.destroy();
      } catch (e) {}
      state.hlsInstance = null;
    }

    try {
      hlsVideo.pause();
      hlsVideo.removeAttribute('src');
      hlsVideo.load();
    } catch (e) {}

    embedStage.innerHTML = '';
    embedStage.className = 'embed-stage hidden';
    hlsVideo.className = 'hls-video';
    playerLoader.className = 'center-overlay hidden';
    autoplayOverlay.className = 'center-overlay hidden';
    playerError.className = 'center-overlay hidden';
  }

  function openPlayer(slug) {
    teardownPlayer();
    hideSearchDropdown();

    state.view = 'player';
    state.currentSlug = slug;
    state.channelInfo = null;
    state.playerMode = 'hls';

    addRecent(slug);

    homeView.className = 'view hidden';
    playerView.className = 'player-view';
    document.title = slug + ' — Kick TV';

    playerName.textContent = slug;
    playerViewers.textContent = '';
    playerTitle.textContent = '';
    liveDot.style.backgroundColor = '#53fc18';
    updateModeButton();
    updatePlayButton();
    btnQuality.textContent = 'Qualidade: Auto';
    qualityMenu.innerHTML = '';

    showLoader('Carregando ' + slug + '...');
    showHud(true);

    getJson(
      '/api/channel/' + encodeURIComponent(slug),
      function (info) {
        if (state.view !== 'player' || state.currentSlug !== slug) return;
        state.channelInfo = info;

        playerName.textContent = info.username || slug;
        document.title = (info.username || slug) + ' — Kick TV';
        playerTitle.textContent = info.title || '';

        if (info.isLive) {
          liveDot.style.backgroundColor = '#e52535';
          playerViewers.textContent = formatViewers(info.viewers) + ' assistindo';
          if (info.hasHls) {
            startHlsMode(slug);
          } else {
            startEmbedMode(slug);
          }
        } else {
          liveDot.style.backgroundColor = '#64748b';
          playerViewers.textContent = 'Offline';
          showError('Canal offline', (info.username || slug) + ' não está ao vivo no momento.', true);
        }
      },
      function (errMsg, status) {
        if (state.view !== 'player' || state.currentSlug !== slug) return;
        if (status === 404) {
          showError('Canal não encontrado', 'Não encontramos o canal "' + slug + '" na Kick.', false);
        } else {
          showError('Erro ao carregar canal', errMsg || 'Tente novamente ou abra o Player Oficial.', true);
        }
      }
    );
  }

  function showLoader(msg) {
    loaderText.textContent = msg;
    playerLoader.className = 'center-overlay';
    playerError.className = 'center-overlay hidden';
    autoplayOverlay.className = 'center-overlay hidden';
  }

  function hideLoader() {
    playerLoader.className = 'center-overlay hidden';
  }

  function showError(title, desc, allowEmbed) {
    hideLoader();
    autoplayOverlay.className = 'center-overlay hidden';
    errorTitle.textContent = title;
    errorDesc.textContent = desc;
    errEmbedBtn.className = allowEmbed ? 'btn-secondary' : 'btn-secondary hidden';
    playerError.className = 'center-overlay';
    showHud(true);
    try { errRetryBtn.focus(); } catch (e) {}
  }

  function updateModeButton() {
    if (state.playerMode === 'hls') {
      btnMode.textContent = 'Modo: Leve';
      removeClass(playerView, 'embed-mode');
      addClass(embedTopActions, 'hidden');
    } else {
      btnMode.textContent = 'Modo: Oficial';
      addClass(playerView, 'embed-mode');
      removeClass(embedTopActions, 'hidden');
    }
  }

  function startHlsMode(slug) {
    teardownPlayer();
    state.playerMode = 'hls';
    updateModeButton();
    showLoader('Iniciando vídeo de ' + slug + '...');
    showHud(true);

    var manifestUrl = '/api/hls/' + encodeURIComponent(slug) + '.m3u8?t=' + Date.now();

    if (window.Hls && window.Hls.isSupported()) {
      var hls = new window.Hls({
        enableWorker: false,
        lowLatencyMode: false,
        liveSyncDuration: 4,
        liveMaxLatencyDuration: 8,
        maxLiveSyncPlaybackRate: 1.06,
        maxBufferLength: 10,
        maxMaxBufferLength: 20,
        backBufferLength: 6,
        nudgeMaxRetry: 5,
        startLevel: -1,
        capLevelToPlayerSize: true
      });
      state.hlsInstance = hls;

      hls.loadSource(manifestUrl);
      hls.attachMedia(hlsVideo);

      hls.on(window.Hls.Events.MANIFEST_PARSED, function () {
        if (state.hlsInstance !== hls) return;
        buildQualityMenu(hls);
        hideLoader();
        attemptPlay();
      });

      hls.on(window.Hls.Events.LEVEL_SWITCHED, function (evt, data) {
        if (state.hlsInstance !== hls) return;
        updateQualityLabel(hls, data.level);
      });

      var networkRetries = 0;
      hls.on(window.Hls.Events.ERROR, function (evt, data) {
        if (state.hlsInstance !== hls || !data || !data.fatal) return;
        if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 2) {
          networkRetries += 1;
          hls.startLoad();
          return;
        }
        if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
          return;
        }
        startEmbedMode(slug);
      });
    } else if (hlsVideo.canPlayType && hlsVideo.canPlayType('application/vnd.apple.mpegurl')) {
      hlsVideo.src = manifestUrl;
      btnQuality.textContent = 'Qualidade: Auto';
      hideLoader();
      attemptPlay();
    } else {
      startEmbedMode(slug);
    }
  }

  function startEmbedMode(slug) {
    teardownPlayer();
    state.playerMode = 'embed';
    updateModeButton();
    hlsVideo.className = 'hls-video hidden';
    embedStage.className = 'embed-stage';

    var embedUrl = (state.channelInfo && state.channelInfo.embedUrl)
      ? state.channelInfo.embedUrl
      : ('https://player.kick.com/' + encodeURIComponent(slug) + '?autoplay=true');

    var iframe = document.createElement('iframe');
    iframe.className = 'embed-iframe';
    iframe.src = embedUrl;
    iframe.setAttribute('allowfullscreen', 'true');
    iframe.setAttribute('frameborder', '0');
    iframe.setAttribute('scrolling', 'no');
    iframe.setAttribute('allow', 'autoplay; fullscreen; encrypted-media; picture-in-picture');
    embedStage.appendChild(iframe);

    showHud(false);
  }

  function attemptPlay() {
    try {
      hlsVideo.muted = false;
      var p = hlsVideo.play();
      if (p && typeof p.then === 'function') {
        p.then(function () {
          autoplayOverlay.className = 'center-overlay hidden';
          updatePlayButton();
          scheduleHudHide();
        }).catch(function () {
          autoplayOverlay.className = 'center-overlay';
          updatePlayButton();
          try { autoplayBtn.focus(); } catch (e) {}
        });
      } else {
        updatePlayButton();
        scheduleHudHide();
      }
    } catch (e) {
      autoplayOverlay.className = 'center-overlay';
    }
  }

  function togglePlayPause() {
    if (state.playerMode !== 'hls') return;
    if (hlsVideo.paused) {
      attemptPlay();
    } else {
      hlsVideo.pause();
      updatePlayButton();
      showHud(true);
    }
  }

  function updatePlayButton() {
    if (hlsVideo.paused) {
      btnPlay.innerHTML = '&#9654; Tocar';
    } else {
      btnPlay.innerHTML = '&#10074;&#10074; Pausar';
    }
  }

  function jumpToLive() {
    if (state.playerMode !== 'hls') return;
    try {
      if (state.hlsInstance && state.hlsInstance.liveSyncPosition) {
        hlsVideo.currentTime = state.hlsInstance.liveSyncPosition;
      } else if (hlsVideo.buffered && hlsVideo.buffered.length) {
        hlsVideo.currentTime = hlsVideo.buffered.end(hlsVideo.buffered.length - 1) - 1;
      }
      if (hlsVideo.paused) {
        attemptPlay();
      }
    } catch (e) {}
    showHud(false);
  }

  // ============ SELETOR DE QUALIDADE ============

  function buildQualityMenu(hls) {
    var levels = hls.levels || [];
    if (!levels.length) {
      btnQuality.textContent = 'Qualidade: Auto';
      qualityMenu.innerHTML = '';
      return;
    }

    var sorted = [];
    for (var i = 0; i < levels.length; i++) {
      var lv = levels[i];
      var h = lv.height || 0;
      var fps = lv.frameRate ? Math.round(lv.frameRate) : 0;
      var label = h ? (h + 'p' + (fps >= 50 ? fps : '')) : ('Nível ' + (i + 1));
      sorted.push({ index: i, height: h, fps: fps, bitrate: lv.bitrate || 0, label: label });
    }
    sorted.sort(function (a, b) {
      if (b.height !== a.height) return b.height - a.height;
      return b.bitrate - a.bitrate;
    });

    var html = '<button type="button" class="quality-opt active" data-level="-1">Auto (Recomendado)</button>';
    for (var j = 0; j < sorted.length; j++) {
      html += '<button type="button" class="quality-opt" data-level="' + sorted[j].index + '">' +
        escapeHtml(sorted[j].label) + '</button>';
    }
    qualityMenu.innerHTML = html;
    updateQualityLabel(hls, hls.currentLevel);
  }

  function updateQualityLabel(hls, activeIdx) {
    var auto = hls.autoLevelEnabled;
    var levels = hls.levels || [];
    var lv = (activeIdx >= 0 && levels[activeIdx]) ? levels[activeIdx] : null;
    var resText = lv && lv.height ? (lv.height + 'p') : '';

    if (auto) {
      btnQuality.textContent = resText ? ('Qualidade: Auto (' + resText + ')') : 'Qualidade: Auto';
    } else {
      btnQuality.textContent = 'Qualidade: ' + (resText || 'Manual');
    }

    var opts = qualityMenu.getElementsByTagName('button');
    var targetVal = auto ? '-1' : String(hls.currentLevel);
    for (var i = 0; i < opts.length; i++) {
      opts[i].className = opts[i].getAttribute('data-level') === targetVal
        ? 'quality-opt active'
        : 'quality-opt';
    }
  }

  function toggleQualityMenu() {
    if (!qualityMenu.innerHTML) return;
    if (hasClass(qualityMenu, 'hidden')) {
      qualityMenu.className = 'quality-menu';
      showHud(true);
      var activeOpt = qualityMenu.querySelector('.quality-opt.active') || qualityMenu.querySelector('.quality-opt');
      if (activeOpt) {
        try { activeOpt.focus(); } catch (e) {}
      }
    } else {
      closeQualityMenu();
      try { btnQuality.focus(); } catch (e) {}
    }
  }

  function closeQualityMenu() {
    qualityMenu.className = 'quality-menu hidden';
  }

  // ============ TELA CHEIA (COMPATIVEL CHROMIUM 63 / TIZEN) ============

  function isFullscreen() {
    return Boolean(
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement
    );
  }

  function toggleFullscreen() {
    if (isFullscreen()) {
      exitFullscreenSafe();
    } else {
      var el = playerView;
      if (el.requestFullscreen) {
        el.requestFullscreen();
      } else if (el.webkitRequestFullscreen) {
        el.webkitRequestFullscreen();
      } else if (hlsVideo.webkitEnterFullscreen) {
        hlsVideo.webkitEnterFullscreen();
      }
    }
  }

  function exitFullscreenSafe() {
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen();
      } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      }
    } catch (e) {}
  }

  function updateFullscreenButton() {
    btnFullscreen.innerHTML = isFullscreen() ? '&#x2715; Sair tela cheia' : '&#x26F6; Tela cheia';
  }

  // ============ AUTO-HIDE HUD + CURSOR ============

  function clearHudTimer() {
    if (state.hudTimer) {
      clearTimeout(state.hudTimer);
      state.hudTimer = null;
    }
  }

  function hideHudNow() {
    clearHudTimer();
    addClass(playerView, 'hud-hidden');
    setCursorHidden(true);
    try {
      if (document.activeElement && document.activeElement.blur) {
        document.activeElement.blur();
      }
    } catch (e) {}
  }

  function showHud(keepVisible) {
    clearHudTimer();
    removeClass(playerView, 'hud-hidden');
    setCursorHidden(false);
    if (!keepVisible) {
      scheduleHudHide();
    }
  }

  function scheduleHudHide() {
    clearHudTimer();
    if (state.view !== 'player') return;
    if (state.playerMode === 'hls' && hlsVideo.paused) return;
    if (!hasClass(qualityMenu, 'hidden')) return;
    if (!hasClass(switchModal, 'hidden')) return;
    if (!hasClass(playerError, 'hidden')) return;
    if (!hasClass(autoplayOverlay, 'hidden')) return;

    state.hudTimer = setTimeout(function () {
      hideHudNow();
    }, 3500);
  }

  // ============ MODAL TROCAR CANAL ============

  function openSwitchModal() {
    closeQualityMenu();
    switchInput.value = '';
    switchModal.className = 'modal-backdrop';
    showHud(true);
    setTimeout(function () {
      try { switchInput.focus(); } catch (e) {}
    }, 50);
  }

  function closeSwitchModal() {
    switchModal.className = 'modal-backdrop hidden';
  }

  // ============ EVENTOS ============

  brandLink.addEventListener('click', function (e) {
    e.preventDefault();
    navigateTo('/');
  });

  searchForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var slug = sanitizeSlug(searchInput.value);
    if (!slug) return;
    searchInput.value = '';
    hideSearchDropdown();
    navigateTo('/' + encodeURIComponent(slug));
  });

  searchInput.addEventListener('input', function () {
    if (state.searchTimer) clearTimeout(state.searchTimer);
    var val = searchInput.value;
    state.searchTimer = setTimeout(function () {
      runSearch(val);
    }, 320);
  });

  document.addEventListener('click', function (e) {
    if (!searchForm.contains(e.target)) {
      hideSearchDropdown();
    }
  });

  searchDropdown.addEventListener('click', function (e) {
    var el = e.target;
    while (el && el !== searchDropdown) {
      if (el.getAttribute && el.getAttribute('data-slug')) {
        e.preventDefault();
        var s = el.getAttribute('data-slug');
        searchInput.value = '';
        hideSearchDropdown();
        navigateTo('/' + encodeURIComponent(s));
        return;
      }
      el = el.parentNode;
    }
  });

  recentList.addEventListener('click', function (e) {
    var el = e.target;
    while (el && el !== recentList) {
      if (el.getAttribute && el.getAttribute('data-slug')) {
        e.preventDefault();
        navigateTo('/' + encodeURIComponent(el.getAttribute('data-slug')));
        return;
      }
      el = el.parentNode;
    }
  });

  clearRecentBtn.addEventListener('click', function () {
    try { window.localStorage.removeItem(RECENT_KEY); } catch (e) {}
    renderRecent();
  });

  langTabs.addEventListener('click', function (e) {
    var target = e.target;
    if (target && target.getAttribute && target.getAttribute('data-lang')) {
      loadLivestreams(target.getAttribute('data-lang'));
    }
  });

  refreshBtn.addEventListener('click', function () {
    loadLivestreams(state.lang);
  });

  homeRetryBtn.addEventListener('click', function () {
    loadLivestreams(state.lang);
  });

  streamsGrid.addEventListener('click', function (e) {
    var el = e.target;
    while (el && el !== streamsGrid) {
      if (el.getAttribute && el.getAttribute('data-slug')) {
        e.preventDefault();
        navigateTo('/' + encodeURIComponent(el.getAttribute('data-slug')));
        return;
      }
      el = el.parentNode;
    }
  });

  // Eventos do Player
  btnBack.addEventListener('click', function () {
    navigateTo('/');
  });

  btnBackEmbed.addEventListener('click', function () {
    navigateTo('/');
  });

  btnSwitch.addEventListener('click', function () {
    openSwitchModal();
  });

  btnSwitchEmbed.addEventListener('click', function () {
    openSwitchModal();
  });

  switchCancel.addEventListener('click', function () {
    closeSwitchModal();
    scheduleHudHide();
  });

  switchForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var slug = sanitizeSlug(switchInput.value);
    if (!slug) return;
    closeSwitchModal();
    navigateTo('/' + encodeURIComponent(slug));
  });

  btnMode.addEventListener('click', function () {
    if (!state.currentSlug) return;
    if (state.playerMode === 'hls') {
      startEmbedMode(state.currentSlug);
    } else {
      startHlsMode(state.currentSlug);
    }
  });

  btnModeEmbed.addEventListener('click', function () {
    if (!state.currentSlug) return;
    startHlsMode(state.currentSlug);
  });

  btnPlay.addEventListener('click', function () {
    togglePlayPause();
  });

  btnLive.addEventListener('click', function () {
    jumpToLive();
  });

  btnQuality.addEventListener('click', function () {
    toggleQualityMenu();
  });

  qualityMenu.addEventListener('click', function (e) {
    var target = e.target;
    if (!target || !target.getAttribute) return;
    var levelStr = target.getAttribute('data-level');
    if (levelStr === null || !state.hlsInstance) return;
    var levelIdx = parseInt(levelStr, 10);
    state.hlsInstance.currentLevel = levelIdx;
    updateQualityLabel(state.hlsInstance, levelIdx);
    closeQualityMenu();
    scheduleHudHide();
  });

  btnFullscreen.addEventListener('click', function () {
    toggleFullscreen();
  });

  autoplayBtn.addEventListener('click', function () {
    attemptPlay();
  });

  errRetryBtn.addEventListener('click', function () {
    if (state.currentSlug) openPlayer(state.currentSlug);
  });

  errEmbedBtn.addEventListener('click', function () {
    if (state.currentSlug) startEmbedMode(state.currentSlug);
  });

  errHomeBtn.addEventListener('click', function () {
    navigateTo('/');
  });

  // Clique direto no video (sem div bloqueando em cima)
  hlsVideo.addEventListener('click', function () {
    if (!hasClass(qualityMenu, 'hidden')) {
      closeQualityMenu();
      scheduleHudHide();
      return;
    }
    if (hasClass(playerView, 'hud-hidden')) {
      showHud(false);
    } else {
      hideHudNow();
    }
  });

  playerView.addEventListener('mousemove', function (e) {
    if (state.view !== 'player') return;
    var dx = Math.abs(e.clientX - state.lastMouseX);
    var dy = Math.abs(e.clientY - state.lastMouseY);
    if (state.lastMouseX >= 0 && dx <= 4 && dy <= 4) {
      return;
    }
    state.lastMouseX = e.clientX;
    state.lastMouseY = e.clientY;
    showHud(false);
  });

  hlsVideo.addEventListener('play', updatePlayButton);
  hlsVideo.addEventListener('pause', updatePlayButton);
  hlsVideo.addEventListener('waiting', function () {
    if (state.view === 'player' && state.playerMode === 'hls') {
      showLoader('Carregando buffer...');
    }
  });
  hlsVideo.addEventListener('playing', function () {
    hideLoader();
    autoplayOverlay.className = 'center-overlay hidden';
    updatePlayButton();
    scheduleHudHide();
  });

  document.addEventListener('fullscreenchange', updateFullscreenButton);
  document.addEventListener('webkitfullscreenchange', updateFullscreenButton);

  // Navegacao completa por setas e atalhos do controle remoto Samsung Tizen
  document.addEventListener('keydown', function (e) {
    var key = e.keyCode || e.which;
    var tag = (document.activeElement && document.activeElement.tagName) || '';

    // Nao bloqueia digitacao no teclado da TV dentro de campos de texto
    if (tag === 'INPUT') {
      if (key === 27 || key === 10009) {
        if (!hasClass(switchModal, 'hidden')) {
          closeSwitchModal();
          scheduleHudHide();
        } else {
          hideSearchDropdown();
          try { document.activeElement.blur(); } catch (err) {}
        }
      } else if (key === 40 && state.view === 'home') {
        // Seta para baixo sai da barra de pesquisa para os itens abaixo
        e.preventDefault();
        moveSpatialFocus('down');
      }
      return;
    }

    // Navegacao por setas (Cima=38, Baixo=40, Esquerda=37, Direita=39)
    if (key === 37 || key === 38 || key === 39 || key === 40) {
      e.preventDefault();
      if (state.view === 'player' && hasClass(playerView, 'hud-hidden')) {
        showHud(false);
        if (state.playerMode === 'hls' && isElementVisible(btnPlay)) {
          btnPlay.focus();
        } else if (isElementVisible(btnBack)) {
          btnBack.focus();
        }
        return;
      }
      if (state.view === 'player') {
        showHud(false);
      }
      var dir = key === 37 ? 'left' : (key === 38 ? 'up' : (key === 39 ? 'right' : 'down'));
      moveSpatialFocus(dir);
      return;
    }

    // Atalhos especificos dentro do Player
    if (state.view !== 'player') return;

    showHud(false);

    // Enter (13) quando nenhum botao esta focado -> mostra HUD e foca Play
    if (key === 13 && tag !== 'BUTTON' && tag !== 'A') {
      e.preventDefault();
      if (state.playerMode === 'hls' && isElementVisible(btnPlay)) {
        btnPlay.focus();
      }
      return;
    }

    // MediaPlay (415), MediaPause (19), MediaPlayPause (10252), Space (32)
    if (key === 415 || key === 19 || key === 10252 || (key === 32 && tag !== 'BUTTON')) {
      e.preventDefault();
      togglePlayPause();
      return;
    }

    // F = Tela cheia
    if (key === 70) {
      e.preventDefault();
      toggleFullscreen();
      return;
    }

    // Escape (27) ou Tizen Return (10009)
    if (key === 27 || key === 10009) {
      if (!hasClass(switchModal, 'hidden')) {
        e.preventDefault();
        closeSwitchModal();
        scheduleHudHide();
      } else if (!hasClass(qualityMenu, 'hidden')) {
        e.preventDefault();
        closeQualityMenu();
        try { btnQuality.focus(); } catch (err) {}
        scheduleHudHide();
      } else if (!isFullscreen()) {
        e.preventDefault();
        navigateTo('/');
      }
    }
  });

  window.addEventListener('popstate', handleRoute);

  // Inicializacao
  handleRoute();
})();
