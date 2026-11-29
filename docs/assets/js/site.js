/* Phosphor Notes site: theme, navigation, release lookup. No dependencies. */
(function () {
  'use strict';

  var THEME_KEY = 'phosphor-theme';
  var REPO = 'adcaudill/phosphor-notes';
  var RELEASE_CACHE_KEY = 'phosphor-latest-release';
  var root = document.documentElement;

  function store(fn) {
    try {
      return fn();
    } catch (e) {
      return null;
    }
  }

  /* ---------- Theme ---------- */

  function effectiveTheme() {
    var t = root.getAttribute('data-theme');
    if (t === 'light' || t === 'dark') return t;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  document.querySelectorAll('.theme-toggle').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var next = effectiveTheme() === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      store(function () {
        localStorage.setItem(THEME_KEY, next);
      });
    });
  });

  /* ---------- Menus ---------- */

  var navToggle = document.querySelector('.nav-toggle');
  var nav = document.getElementById('site-nav');
  if (navToggle && nav) {
    navToggle.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      navToggle.setAttribute('aria-expanded', String(open));
    });
    nav.addEventListener('click', function (e) {
      if (e.target.closest('a')) {
        nav.classList.remove('open');
        navToggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  var docsToggle = document.querySelector('.docs-nav-toggle');
  if (docsToggle) {
    docsToggle.addEventListener('click', function () {
      var open = docsToggle.parentElement.classList.toggle('open');
      docsToggle.setAttribute('aria-expanded', String(open));
    });
  }

  /* ---------- Palette preview (home) ---------- */

  // Fixed allowlist: the image URL never comes from page/DOM text.
  var PALETTES = {
    dark: { src: '/images/app/editor-dark.webp', name: 'Snow' },
    'dark-amber': { src: '/images/app/editor-dark-amber.webp', name: 'Amber' },
    'dark-green': { src: '/images/app/editor-dark-green.webp', name: 'Green' }
  };
  var paletteImg = document.querySelector('[data-palette-img]');
  if (paletteImg) {
    document.querySelectorAll('[data-palette]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-palette');
        if (!Object.prototype.hasOwnProperty.call(PALETTES, key)) return;
        var palette = PALETTES[key];
        paletteImg.src = palette.src;
        paletteImg.alt = 'Phosphor Notes in the ' + palette.name + ' palette';
        document.querySelectorAll('[data-palette]').forEach(function (b) {
          b.setAttribute('aria-selected', String(b === btn));
        });
      });
    });
  }

  /* ---------- OS detection ---------- */

  function detectOS() {
    var p = ((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '').toLowerCase();
    var ua = navigator.userAgent.toLowerCase();
    if (/iphone|ipad|android/.test(ua)) return 'mobile';
    if (p.indexOf('mac') === 0 || /mac os x/.test(ua)) return 'mac';
    if (p.indexOf('win') === 0 || /windows/.test(ua)) return 'windows';
    if (/linux|x11|cros/.test(p + ' ' + ua)) return 'linux';
    return null;
  }

  var OS_NAMES = { mac: 'macOS', windows: 'Windows', linux: 'Linux' };
  var os = detectOS();

  // Home page hero button.
  var osLabel = document.querySelector('[data-os-label]');
  if (osLabel && OS_NAMES[os]) osLabel.textContent = 'Download for ' + OS_NAMES[os];

  /* ---------- Latest release (download page + hero pill) ---------- */

  var ASSETS = {
    'mac-arm64': /-arm64\.dmg$/,
    'mac-x64': /-x64\.dmg$/,
    'win-x64': /-setup-x64\.exe$/,
    'win-arm64': /-setup-arm64\.exe$/,
    'appimage-x64': /-x86_64\.AppImage$/,
    'appimage-arm64': /-arm64\.AppImage$/,
    'deb-x64': /-amd64\.deb$/,
    'deb-arm64': /-arm64\.deb$/
  };
  var PRIMARY = { mac: 'mac-arm64', windows: 'win-x64', linux: 'appimage-x64' };
  var PRIMARY_LABEL = {
    mac: 'Download for macOS',
    windows: 'Download for Windows',
    linux: 'Download AppImage for Linux'
  };

  var needsRelease = document.querySelector('[data-asset], [data-release-pill], [data-dl-primary]');
  if (!needsRelease) return;

  function formatSize(bytes) {
    return bytes ? Math.round(bytes / 1048576) + ' MB' : '';
  }

  function applyRelease(rel) {
    if (!rel || !rel.tag_name) return;
    var version = rel.tag_name.replace(/^v/, '');
    var date = rel.published_at
      ? new Date(rel.published_at).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
      : '';

    var pillV = document.querySelector('[data-release-version]');
    var pillT = document.querySelector('[data-release-text]');
    if (pillV && pillT) {
      pillV.textContent = 'v' + version;
      pillT.textContent = 'is out. See what’s new';
    }

    var urls = {};
    (rel.assets || []).forEach(function (a) {
      Object.keys(ASSETS).forEach(function (key) {
        if (!urls[key] && ASSETS[key].test(a.name)) urls[key] = { url: a.browser_download_url, size: a.size };
      });
    });

    document.querySelectorAll('[data-asset]').forEach(function (link) {
      var hit = urls[link.getAttribute('data-asset')];
      if (!hit) return;
      link.href = hit.url;
      var fmt = link.querySelector('.fmt');
      if (fmt && hit.size) fmt.textContent = fmt.textContent + ' · ' + formatSize(hit.size);
    });

    var ver = document.querySelector('[data-dl-version]');
    if (ver) {
      ver.innerHTML = '';
      var a = document.createElement('a');
      a.href = rel.html_url;
      a.textContent = 'Version ' + version + (date ? ' · ' + date : '') + ' · Release notes';
      ver.appendChild(a);
    }

    var primary = document.querySelector('[data-dl-primary]');
    if (primary && PRIMARY[os] && urls[PRIMARY[os]]) {
      primary.href = urls[PRIMARY[os]].url;
      var label = primary.querySelector('[data-dl-primary-label]');
      if (label) label.textContent = PRIMARY_LABEL[os];
      if (os === 'mac' && ver && urls['mac-x64']) {
        ver.appendChild(document.createTextNode(' · '));
        var intel = document.createElement('a');
        intel.href = urls['mac-x64'].url;
        intel.textContent = 'Intel Mac?';
        ver.appendChild(intel);
      }
    }
  }

  // Highlight the visitor's platform on the download page.
  var card = OS_NAMES[os] && document.querySelector('.dl-card[data-os="' + os + '"]');
  if (card) card.classList.add('is-detected');

  var cached = store(function () {
    return JSON.parse(sessionStorage.getItem(RELEASE_CACHE_KEY) || 'null');
  });
  if (cached) {
    applyRelease(cached);
    return;
  }

  if (!window.fetch) return;
  fetch('https://api.github.com/repos/' + REPO + '/releases/latest', {
    headers: { Accept: 'application/vnd.github+json' }
  })
    .then(function (r) {
      return r.ok ? r.json() : null;
    })
    .then(function (rel) {
      if (!rel) return;
      var slim = {
        tag_name: rel.tag_name,
        published_at: rel.published_at,
        html_url: rel.html_url,
        assets: (rel.assets || []).map(function (a) {
          return { name: a.name, size: a.size, browser_download_url: a.browser_download_url };
        })
      };
      store(function () {
        sessionStorage.setItem(RELEASE_CACHE_KEY, JSON.stringify(slim));
      });
      applyRelease(slim);
    })
    .catch(function () {
      /* Links already point at the GitHub releases page. */
    });
})();
