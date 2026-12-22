/**
 * МатБақылау — Прокторинг қозғалтқышы
 * Вкладка ауыстыру, терезені жоғалту, толық экраннан шығу, көшіру әрекеті
 * және getDisplayMedia арқылы экран скриншоттарын түсіру.
 */
(function () {
  function isScreenShareSupported() {
    return !!(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function');
  }

  function detectDeviceInfo() {
    const ua = navigator.userAgent || '';
    let os = 'Белгісіз жүйе';
    if (/Windows/i.test(ua)) os = 'Windows';
    else if (/Macintosh|Mac OS/i.test(ua)) os = 'macOS';
    else if (/Android/i.test(ua)) os = 'Android';
    else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
    else if (/Linux/i.test(ua)) os = 'Linux';

    let browser = 'Браузер';
    if (/Edg\//i.test(ua)) browser = 'Edge';
    else if (/Chrome\//i.test(ua)) browser = 'Chrome';
    else if (/Firefox\//i.test(ua)) browser = 'Firefox';
    else if (/Safari\//i.test(ua)) browser = 'Safari';

    const form = /Mobi|Android|iPhone/i.test(ua) ? 'Телефон' : 'Компьютер';
    return `${os} • ${browser} (${form})`;
  }

  class ProctorEngine {
    constructor(options) {
      this.config = options.config || {};
      this.onEvent = options.onEvent || (() => {});
      this.onScreenshot = options.onScreenshot || (() => {});
      this.onAwayReturn = options.onAwayReturn || (() => {});
      this.onLockChange = options.onLockChange || (() => {});

      this.active = false;
      this.awaySince = null;
      this.awayReason = null;
      this.wasInFullscreen = false;
      this.screenStream = null;
      this.displaySurface = null;
      this.shotTimer = null;
      this.videoEl = document.getElementById('screenCaptureVideo');
      this.canvasEl = document.getElementById('screenCaptureCanvas');

      // Bound listeners
      this._onVisibility = this._handleVisibility.bind(this);
      this._onBlur = this._handleBlur.bind(this);
      this._onFocus = this._handleFocus.bind(this);
      this._onFullscreen = this._handleFullscreen.bind(this);
      this._onCopy = this._handleCopy.bind(this);
      this._onContext = this._handleContext.bind(this);
      this._onKeyDown = this._handleKeyDown.bind(this);
      this._onBeforeUnload = this._handleBeforeUnload.bind(this);
    }

    async requestScreenShare() {
      if (!isScreenShareSupported()) {
        return { ok: false, unsupported: true, message: 'Бұл браузер немесе құрылғы экранмен бөлісуді қолдамайды (компьютерде Chrome/Edge қолданыңыз).' };
      }
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: {
            displaySurface: 'monitor',
            frameRate: { ideal: 5, max: 10 },
          },
          audio: false,
        });

        // Stop previous if any
        this.stopScreenShare(true);

        const track = stream.getVideoTracks()[0];
        const settings = track.getSettings ? track.getSettings() : {};
        this.displaySurface = settings.displaySurface || 'unknown';
        this.screenStream = stream;

        this.videoEl.srcObject = stream;
        await this.videoEl.play().catch(() => {});

        track.addEventListener('ended', () => {
          if (this.active && this.config.requireScreenShare) {
            this.screenStream = null;
            this.onEvent({
              type: 'screenshare_stop',
              severity: 'danger',
              label: 'Экранмен бөлісуді тоқтатты!',
              detail: 'Жұмыс уақытша бұғатталды. Қайта қосылуы талап етілді.',
            });
            this.onLockChange({ locked: true, reason: 'screenshare' });
          } else {
            this.screenStream = null;
          }
        });

        return {
          ok: true,
          displaySurface: this.displaySurface,
          isEntireScreen: this.displaySurface === 'monitor' || this.displaySurface === 'unknown',
        };
      } catch (err) {
        return {
          ok: false,
          unsupported: false,
          message: err && err.name === 'NotAllowedError'
            ? 'Экранмен бөлісуге рұқсат берілмеді.'
            : 'Экранды қосу мүмкін болмады. Қайта көріңіз.',
        };
      }
    }

    hasScreenShare() {
      return !!(this.screenStream && this.screenStream.active && this.screenStream.getVideoTracks().some((t) => t.readyState === 'live'));
    }

    stopScreenShare(silent = false) {
      if (this.screenStream) {
        this.screenStream.getTracks().forEach((t) => t.stop());
        this.screenStream = null;
      }
      if (this.videoEl) {
        this.videoEl.srcObject = null;
      }
      if (!silent) {
        this.displaySurface = null;
      }
    }

    async requestFullscreen() {
      const el = document.documentElement;
      if (document.fullscreenElement) {
        this.wasInFullscreen = true;
        return true;
      }
      if (el.requestFullscreen) {
        try {
          await el.requestFullscreen();
          this.wasInFullscreen = !!document.fullscreenElement;
          return this.wasInFullscreen;
        } catch (_) {
          return false;
        }
      }
      return false;
    }

    start() {
      if (this.active) return;
      this.active = true;
      this.awaySince = null;

      document.addEventListener('visibilitychange', this._onVisibility);
      window.addEventListener('blur', this._onBlur);
      window.addEventListener('focus', this._onFocus);
      document.addEventListener('fullscreenchange', this._onFullscreen);
      window.addEventListener('beforeunload', this._onBeforeUnload);

      if (this.config.blockCopy) {
        document.addEventListener('copy', this._onCopy);
        document.addEventListener('cut', this._onCopy);
        document.addEventListener('contextmenu', this._onContext);
        document.addEventListener('keydown', this._onKeyDown);
      }

      // Schedule periodic screenshots if stream is active
      if (this.hasScreenShare()) {
        const intervalSec = Math.max(15, Number(this.config.screenshotIntervalSec) || 30);
        // Take initial shot after 3 seconds
        setTimeout(() => {
          if (this.active) this.captureScreenshot('start', false);
        }, 3000);
        this.shotTimer = setInterval(() => {
          if (this.active && this.hasScreenShare()) {
            const isSuspicious = !!this.awaySince;
            this.captureScreenshot(isSuspicious ? 'away' : 'auto', isSuspicious);
          }
        }, intervalSec * 1000);
      }
    }

    stop() {
      this.active = false;
      if (this.shotTimer) {
        clearInterval(this.shotTimer);
        this.shotTimer = null;
      }
      document.removeEventListener('visibilitychange', this._onVisibility);
      window.removeEventListener('blur', this._onBlur);
      window.removeEventListener('focus', this._onFocus);
      document.removeEventListener('fullscreenchange', this._onFullscreen);
      window.removeEventListener('beforeunload', this._onBeforeUnload);
      document.removeEventListener('copy', this._onCopy);
      document.removeEventListener('cut', this._onCopy);
      document.removeEventListener('contextmenu', this._onContext);
      document.removeEventListener('keydown', this._onKeyDown);

      this.stopScreenShare();

      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }

    captureScreenshot(trigger = 'auto', suspicious = false) {
      if (!this.hasScreenShare() || !this.videoEl || this.videoEl.readyState < 2) return null;
      const vw = this.videoEl.videoWidth;
      const vh = this.videoEl.videoHeight;
      if (!vw || !vh) return null;

      const maxW = (window.MATBAK_CONFIG && window.MATBAK_CONFIG.maxScreenshotWidth) || 1024;
      const quality = (window.MATBAK_CONFIG && window.MATBAK_CONFIG.screenshotQuality) || 0.62;
      const scale = Math.min(1, maxW / vw);
      const cw = Math.round(vw * scale);
      const ch = Math.round(vh * scale);

      this.canvasEl.width = cw;
      this.canvasEl.height = ch;
      const ctx = this.canvasEl.getContext('2d');
      ctx.drawImage(this.videoEl, 0, 0, cw, ch);

      // Stamp timestamp in bottom right for clear evidence
      const nowStr = new Date().toLocaleTimeString('kk-KZ', { hour12: false });
      ctx.fillStyle = suspicious ? 'rgba(180, 35, 24, 0.88)' : 'rgba(23, 33, 30, 0.78)';
      ctx.fillRect(cw - 178, ch - 30, 170, 22);
      ctx.fillStyle = '#ffffff';
      ctx.font = '600 12px monospace';
      ctx.fillText(`${suspicious ? 'БАСҚА БЕТ' : 'ЭКРАН'} ${nowStr}`, cw - 170, ch - 15);

      const dataUrl = this.canvasEl.toDataURL('image/jpeg', quality);
      this.onScreenshot({
        ts: Date.now(),
        trigger,
        suspicious,
        dataUrl,
      });
      return dataUrl;
    }

    _enterAway(reason) {
      if (!this.active || this.awaySince) return;
      this.awaySince = Date.now();
      this.awayReason = reason;

      if (this.config.captureOnExit && this.hasScreenShare()) {
        // Capture frame shortly after switching so the other tab/app shows up on screen share!
        setTimeout(() => {
          if (this.active && this.awaySince) {
            this.captureScreenshot('exit', true);
          }
        }, 1200);
      }

      this.onEvent({
        type: 'tab_exit',
        severity: 'danger',
        label: reason === 'hidden' ? 'Басқа вкладкаға шықты' : 'Басқа терезеге / бағдарламаға ауысты',
        detail: 'Қайта оралу уақыты есептелуде...',
      });
    }

    _exitAway() {
      if (!this.active || !this.awaySince) return;
      const awaySec = Math.max(1, Math.round((Date.now() - this.awaySince) / 1000));
      const reason = this.awayReason;
      this.awaySince = null;
      this.awayReason = null;

      if (this.config.captureOnExit && this.hasScreenShare()) {
        this.captureScreenshot('return', true);
      }

      this.onEvent({
        type: 'tab_return',
        severity: awaySec >= 15 ? 'danger' : 'warn',
        label: 'Қайта оралды',
        detail: `${awaySec} сек сыртта болды (${reason === 'hidden' ? 'басқа вкладка' : 'басқа терезе'})`,
        awaySec,
      });

      this.onAwayReturn(awaySec);
    }

    _handleVisibility() {
      if (document.hidden) {
        this._enterAway('hidden');
      } else {
        this._exitAway();
      }
    }

    _handleBlur() {
      // Short delay so clicking browser fullscreen dialog or screen share UI doesn't false-fire immediately
      setTimeout(() => {
        if (!this.active) return;
        if (!document.hasFocus()) {
          this._enterAway(document.hidden ? 'hidden' : 'blur');
        }
      }, 250);
    }

    _handleFocus() {
      if (!document.hidden) {
        this._exitAway();
      }
    }

    _handleFullscreen() {
      if (!this.active) return;
      if (document.fullscreenElement) {
        this.wasInFullscreen = true;
        return;
      }
      if (this.wasInFullscreen && this.config.requireFullscreen) {
        this.onEvent({
          type: 'fullscreen_exit',
          severity: 'warn',
          label: 'Толық экран режимінен шықты',
          detail: 'Оқушыға толық экранды қайта қосу ескертілді.',
        });
        this.onLockChange({ locked: true, reason: 'fullscreen' });
      }
    }

    _handleCopy(e) {
      e.preventDefault();
      this.onEvent({
        type: 'copy_attempt',
        severity: 'warn',
        label: 'Мәтін көшіру әрекеті',
        detail: 'Көшіру (Copy/Cut) бұғатталды.',
      });
    }

    _handleContext(e) {
      e.preventDefault();
      this.onEvent({
        type: 'context_menu',
        severity: 'warn',
        label: 'Оң жақ батырма басылды',
        detail: 'Контекстік мәзір бұғатталды.',
      });
    }

    _handleKeyDown(e) {
      const k = (e.key || '').toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;
      if (k === 'printscreen') {
        this.onEvent({
          type: 'copy_attempt',
          severity: 'warn',
          label: 'PrintScreen басылды',
          detail: 'Скриншот пернесі тіркелді.',
        });
      } else if (
        k === 'f12' ||
        (ctrl && e.shiftKey && ['i', 'j', 'c'].includes(k)) ||
        (ctrl && ['u', 'p', 's'].includes(k))
      ) {
        e.preventDefault();
        this.onEvent({
          type: 'copy_attempt',
          severity: 'warn',
          label: `Тыйым салынған перне (${e.key})`,
          detail: 'Бет коды / басып шығару / DevTools бұғатталды.',
        });
      }
    }

    _handleBeforeUnload(e) {
      if (this.active) {
        e.preventDefault();
        e.returnValue = '';
      }
    }
  }

  window.MATBAK_PROCTOR = {
    ProctorEngine,
    isScreenShareSupported,
    detectDeviceInfo,
  };
})();
