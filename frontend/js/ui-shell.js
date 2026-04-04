(function () {
  function initPageTransitions() {
    requestAnimationFrame(function () {
      document.body.classList.add('page-ready');
    });

    document.querySelectorAll('a[href]').forEach(function (link) {
      link.addEventListener('click', function (event) {
        if (event.defaultPrevented) return;
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

        var rawHref = link.getAttribute('href');
        if (!rawHref) return;
        if (rawHref.startsWith('#') || rawHref.startsWith('javascript:')) return;
        if (link.target === '_blank' || link.hasAttribute('download')) return;

        var targetUrl;
        try {
          targetUrl = new URL(rawHref, window.location.href);
        } catch (e) {
          return;
        }

        if (targetUrl.href === window.location.href) return;

        event.preventDefault();
        document.body.classList.remove('page-ready');
        document.body.classList.add('page-exit');
        window.setTimeout(function () {
          window.location.href = targetUrl.href;
        }, 220);
      });
    });
  }

  function initMobileSidebar() {
    var app = document.querySelector('.dashboard-app');
    if (!app) return;

    var toggle = document.querySelector('[data-sidebar-toggle]');
    var overlay = app.querySelector('.sidebar-overlay');

    function openSidebar() {
      app.classList.add('sidebar-open');
    }

    function closeSidebar() {
      app.classList.remove('sidebar-open');
    }

    if (toggle) {
      toggle.addEventListener('click', function () {
        if (app.classList.contains('sidebar-open')) {
          closeSidebar();
        } else {
          openSidebar();
        }
      });
    }

    if (overlay) {
      overlay.addEventListener('click', closeSidebar);
    }

    app.querySelectorAll('.nav-link').forEach(function (navLink) {
      navLink.addEventListener('click', function () {
        if (window.matchMedia('(max-width: 1080px)').matches) {
          closeSidebar();
        }
      });
    });

    window.addEventListener('resize', function () {
      if (!window.matchMedia('(max-width: 1080px)').matches) {
        closeSidebar();
      }
    });
  }

  function initCommandPalette() {
    var palette = document.getElementById('commandPalette');
    if (!palette) return;

    var input = document.getElementById('commandPaletteInput');
    var openButton = document.getElementById('openCommandPalette');
    var closeButtons = palette.querySelectorAll('[data-close-palette]');
    var commandButtons = Array.from(palette.querySelectorAll('[data-command]'));

    function openPalette() {
      palette.classList.add('active');
      if (input) {
        input.value = '';
        filterCommands('');
        window.setTimeout(function () {
          input.focus();
        }, 0);
      }
    }

    function closePalette() {
      palette.classList.remove('active');
    }

    function filterCommands(query) {
      var q = query.trim().toLowerCase();
      commandButtons.forEach(function (button) {
        var text = button.textContent.toLowerCase();
        button.style.display = text.includes(q) ? 'flex' : 'none';
      });
    }

    function runCommand(command) {
      closePalette();

      if (command === 'go-dashboard' && typeof window.switchTab === 'function') {
        window.switchTab('dashboard');
      }

      if (command === 'go-cases' && typeof window.switchTab === 'function') {
        window.switchTab('cases');
      }

      if (command === 'go-evidence' && typeof window.switchTab === 'function') {
        window.switchTab('evidence');
      }

      if (command === 'new-case' && typeof window.switchTab === 'function') {
        window.switchTab('cases');
        window.setTimeout(function () {
          var caseTitle = document.getElementById('case-title');
          if (caseTitle) caseTitle.focus();
        }, 60);
      }

      if (command === 'open-locker') {
        window.location.href = '../evidence/evidence-manager.html';
      }

      if (command === 'open-about') {
        window.location.href = '../about/about.html';
      }

      if (command === 'open-support') {
        window.location.href = '../support/support.html';
      }

      if (command === 'logout' && typeof window.logout === 'function') {
        window.logout();
      }
    }

    if (openButton) {
      openButton.addEventListener('click', openPalette);
    }

    closeButtons.forEach(function (button) {
      button.addEventListener('click', closePalette);
    });

    palette.addEventListener('click', function (event) {
      if (event.target === palette) {
        closePalette();
      }
    });

    commandButtons.forEach(function (button) {
      button.addEventListener('click', function () {
        runCommand(button.getAttribute('data-command'));
      });
    });

    if (input) {
      input.addEventListener('input', function () {
        filterCommands(input.value);
      });
    }

    document.addEventListener('keydown', function (event) {
      var kPressed = event.key && event.key.toLowerCase() === 'k';
      if ((event.ctrlKey || event.metaKey) && kPressed) {
        event.preventDefault();
        if (palette.classList.contains('active')) {
          closePalette();
        } else {
          openPalette();
        }
      }

      if (event.key === 'Escape' && palette.classList.contains('active')) {
        closePalette();
      }
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initPageTransitions();
    initMobileSidebar();
    initCommandPalette();
  });
})();
