/**
 * Zenith Chrono — kontroller.
 * Bu fayl faqat bog'laydi: TimerEngine (mantiq) + UI (ko'rinish) + Storage + Audio.
 */
import {
  MODES, POMODORO_PHASES, MS, MINUTE, TICK_INTERVAL_MS,
  EDGE_HOVER_PX, EDGE_CLOSE_MARGIN_PX, RESIZE_DEBOUNCE_MS, ORIENTATION_SETTLE_MS,
  DEFAULT_DURATION
} from './constants.js';
import { TimerEngine } from './engine/timer-engine.js';
import { Storage, recordSession, emptyStatistics } from './storage.js';
import { UI, queryElements } from './ui.js?v=timer-panel-v1';
import { zenithAudio } from './audio.js';
import { setLang, t } from './i18n.js?v=timer-panel-v1';
import { formatDurationHuman } from './format.js';
import {
  toggleFullscreen, isFullscreen, onFullscreenChange, WakeLockManager,
  isMobileViewport, isPortrait, notifications, debounce, enterFullscreen, exitFullscreen
} from './platform.js';

let fontsRegistered = false;

function registerFonts() {
  if (fontsRegistered || typeof FontFace === 'undefined') return;
  fontsRegistered = true;
  const fonts = [
    ['Urbanist', 'urbanist', '100 500'],
    ['Inter', 'inter', '100 500'],
    ['Montserrat', 'montserrat', '100 400'],
    ['JetBrains Mono', 'jetbrainsmono', '100 400'],
    ['Cormorant Garamond', 'cormorantgaramond', '300 400']
  ];
  for (const [name, file, weight] of fonts) {
    const url = new URL('../fonts/' + file + '.woff2', import.meta.url);
    document.fonts.add(new FontFace('Study Timer ' + name, 'url("' + url.href + '")', { weight, display: 'swap' }));
  }
}

export function mountStudyTimer(root, { notifyOutside, goBack, onFullscreen, onControlsHidden, isCurrentUser }) {
  const { els, missing } = queryElements(root);
  if (missing.length) throw new Error('Taymer elementlari yetishmaydi: ' + missing.join(', '));
  registerFonts();

  const shell = els.appBody;
  const listeners = new AbortController();
  const signal = listeners.signal;

  const ui = new UI(els);
  const storage = new Storage({
    fetchFn: null,
    storage: {
      getItem: key => localStorage.getItem(key),
      setItem: (key, value) => { if (isCurrentUser()) localStorage.setItem(key, value); },
      removeItem: key => { if (isCurrentUser()) localStorage.removeItem(key); }
    }
  });
  const wakeLock = new WakeLockManager();
  const engine = new TimerEngine();

  /** Faqat sozlamalar va statistika shu yerda — taymer holati engine'da */
  let state = storage.load();
  let rafId = null;
  let intervalId = null;
  let audioUnlocked = false;
  let fullscreen = false;
  let controlsHidden = false;
  let controlsTimeout = null;

  /* ------------------------------------------------------------- saqlash */

  function snapshot() {
    return {
      ...state,
      settings: { ...state.settings, pomodoro: { ...engine.pomodoroConfig } },
      timerState: engine.serialize()
    };
  }

  const isOpen = () => shell.isConnected;
  const persist = () => { if (isCurrentUser()) storage.save(snapshot()); };
  const persistNow = () => { if (isCurrentUser()) storage.saveNow(snapshot()); };

  /* ------------------------------------------------------- sozlamalarni qo'llash */

  function applySettingsToUI() {
    const s = state.settings;
    setLang(s.lang);
    ui.applyLanguage();
    ui.setTheme(s.theme);
    ui.setFont(s.font);

    els.langSelect.value = s.lang;
    els.volumeSlider.value = String(s.volume);
    els.volumePercent.textContent = `${s.volume}%`;
    els.alarmSoundSelect.value = s.alarmSound;
    els.ambientSoundSelect.value = s.ambientSound;
    els.intervalReminderSelect.value = String(s.intervalReminderMinutes);
    els.checkPreEndWarning.checked = s.preEndWarning;
    els.checkShowDays.checked = s.showDays;
    els.checkAutoRotatePortrait.checked = s.autoRotatePortrait;
    els.checkWakeLock.checked = s.wakeLockEnabled;
    els.checkBrowserNotify.checked = s.browserNotify;
    els.checkEdgeHover.checked = s.edgeHoverEnabled;
    els.eventTitleInput.value = s.eventTitle;

    zenithAudio.setVolume(s.volume);
    engine.reminders.intervalMinutes = s.intervalReminderMinutes;
    engine.reminders.preEndWarning = s.preEndWarning;
    wakeLock.enabled = s.wakeLockEnabled;

    ui.setEventTitle(s.eventTitle);
    syncOrientation();
    ui.renderStats(state.statistics);
    ui.renderPomodoro(engine);
    ui.renderLaps(engine.stopwatch.laps);
    ui.writeDurationInputs(engine.configuredDurationSec);
    ui.applyMode(engine.mode);
  }

  /* --------------------------------------------------------------- chizish */

  function renderNow() {
    const sample = engine.sample();
    ui.render(sample, {
      showDays: state.settings.showDays,
      showClockDate: els.checkClockShowDate.checked,
      now: new Date()
    });
    ui.setStatus(sample.running);
    if (sample.mode === MODES.POMODORO) ui.renderPomodoro(engine);
  }

  /* ------------------------------------------------------------- hodisalar */

  function handleEvents(events) {
    for (const ev of events) {
      if (ev.type === 'interval') {
        notify(t('reminder.interval'), t('reminder.intervalFired', { n: ev.minutes }), { chime: true });
      } else if (ev.type === 'preEnd') {
        notify(t('reminder.preEnd'), t('reminder.preEndFired'), { chime: true });
      } else if (ev.type === 'finished') {
        onFinished(ev);
      }
    }
    if (events.length > 0) persist();
  }

  function onFinished(ev) {
    zenithAudio.playAlarm(state.settings.alarmSound);

    let body;
    if (ev.mode === MODES.POMODORO) {
      body = ev.phase === POMODORO_PHASES.WORK
        ? t('notify.pomoWorkDone', { n: ev.cycles })
        : t('notify.pomoBreakDone');
    } else {
      body = t('notify.durationDone', { duration: formatDurationHuman(ev.nominalMs, t) });
    }

    if (ev.focusMs > 0) {
      state.statistics = recordSession(state.statistics, {
        focusMs: ev.focusMs,
        type: ev.mode,
        title: state.settings.eventTitle || t('session.default'),
        when: new Date()
      });
      ui.renderStats(state.statistics);
    }

    notify(t('notify.finishedTitle'), body, { chime: false });
    persistNow();
  }

  /** Toast + (ruxsat bo'lsa) tizim bildirishnomasi + ovoz */
  function notify(title, body, { chime = false } = {}) {
    if (isOpen()) ui.showToast(body);
    else notifyOutside(body);
    if (chime) zenithAudio.playReminderChime();
    if (state.settings.browserNotify) notifications.show(title, body);
  }

  /* ---------------------------------------------------------------- yuritish */

  function tick() {
    if (!isCurrentUser()) { destroy(); return; }
    handleEvents(engine.tick());
    if (isOpen()) renderNow();
  }

  function startLoops() {
    intervalId = setInterval(tick, TICK_INTERVAL_MS);
    loopRaf();
  }

  /** Sekundomerning yuzinchi ulushlari uchun silliq chizish */
  function loopRaf() {
    if (rafId !== null) cancelAnimationFrame(rafId);
    const step = () => {
      if (isOpen() && engine.mode === MODES.STOPWATCH && engine.stopwatch.running) {
        const sample = engine.sample();
        ui.render(sample, { showDays: state.settings.showDays, now: new Date() });
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
  }

  /* ----------------------------------------------------------- boshqaruvlar */

  function togglePlayPause() {
    unlockAudio();
    if (engine.mode === MODES.CLOCK) return;
    if (engine.mode === MODES.DURATION && engine.duration.totalMs <= 0) {
      const fromInputs = ui.readDurationInputs();
      engine.setConfiguredDuration(fromInputs > 0 ? fromInputs : DEFAULT_DURATION);
      ui.writeDurationInputs(engine.configuredDurationSec);
    }
    engine.toggle();
    if (engine.isRunning) wakeLock.request();
    renderNow();
    persist();
  }

  function resetCurrent() {
    engine.reset();
    if (engine.mode === MODES.DURATION) ui.writeDurationInputs(engine.configuredDurationSec);
    ui.renderLaps(engine.stopwatch.laps);
    renderNow();
    persist();
  }

  function switchMode(mode) {
    engine.setMode(mode);
    ui.applyMode(mode);
    if (mode === MODES.DURATION) ui.writeDurationInputs(engine.configuredDurationSec);
    renderNow();
    persist();
  }

  function unlockAudio() {
    if (audioUnlocked) return;
    audioUnlocked = zenithAudio.unlock();
  }

  /* ------------------------------------------------------------- orientatsiya */

  function syncOrientation() {
    const mobile = isMobileViewport();
    const { autoRotatePortrait, isRotated90 } = state.settings;
    els.rotateTimerBtn.hidden = !mobile;
    ui.setRotated(mobile && (autoRotatePortrait ? isPortrait() : isRotated90));
  }

  /* ------------------------------------------------------------- listenerlar */

  function wireEvents() {
    shell.addEventListener('click', (event) => {
      if (!fullscreen) return;
      if (controlsHidden) {
        event.preventDefault();
        event.stopImmediatePropagation();
        ui.resetIdle();
      }
      showFullscreenControls(true);
    }, { capture: true });
    // Panelni ochish/yopish
    shell.addEventListener('mousemove', (e) => {
      ui.resetIdle();
      if (!state.settings.edgeHoverEnabled) return;
      const x = e.clientX - shell.getBoundingClientRect().left;
      if (x <= EDGE_HOVER_PX && !ui.drawerOpen) {
        ui.openDrawer();
        return;
      }
      if (!ui.isPinned && ui.drawerOpen) {
        const threshold = els.settingsDrawer.offsetWidth + EDGE_CLOSE_MARGIN_PX;
        const tag = root.activeElement?.tagName;
        if (x > threshold && tag !== 'SELECT' && tag !== 'INPUT') ui.closeDrawer();
      }
    });
    shell.addEventListener('keydown', () => ui.resetIdle(), { capture: true });
    shell.addEventListener('pointerdown', unlockAudio);
    shell.addEventListener('keydown', unlockAudio);

    els.hoverZone.addEventListener('click', () => ui.openDrawer());
    els.timerBack.addEventListener('click', goBack);
    root.getElementById('timerControlsTrigger').addEventListener('click', () => {
      ui.openDrawer();
      ui.focusFirst(els.settingsDrawer);
    });
    els.hoverZone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        ui.openDrawer();
        ui.focusFirst(els.settingsDrawer);
      }
    });
    els.drawerBackdrop.addEventListener('click', () => ui.closeDrawer({ force: true }));
    els.closeDrawerBtn.addEventListener('click', () => {
      ui.setPinned(false);
      ui.closeDrawer({ force: true });
    });
    els.pinDrawerBtn.addEventListener('click', () => ui.setPinned(!ui.isPinned));
    els.openSettingsHeaderBtn.addEventListener('click', () => {
      if (ui.settingsViewOpen) ui.showTimerView();
      else ui.showSettingsView();
    });
    els.backToTimerBtn.addEventListener('click', () => ui.showTimerView());

    // Rejimlar
    els.modeTabs.forEach((tab) => {
      tab.addEventListener('click', () => switchMode(tab.dataset.mode));
    });

    // Asosiy boshqaruv
    els.toggleRunBtn.addEventListener('click', togglePlayPause);
    els.digitsContainer.addEventListener('click', togglePlayPause);
    els.digitsContainer.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        togglePlayPause();
      }
    });
    els.resetBtn.addEventListener('click', resetCurrent);

    els.adjustChips.forEach((btn) => {
      btn.addEventListener('click', () => {
        engine.adjust(Number(btn.dataset.add) * MS);
        if (engine.mode === MODES.DURATION) ui.writeDurationInputs(engine.configuredDurationSec);
        renderNow();
        persist();
      });
    });

    // Davomiylik
    const onDurationInput = () => {
      const total = ui.readDurationInputs();
      engine.setConfiguredDuration(total);
      renderNow();
      persist();
    };
    [els.inputDays, els.inputHours, els.inputMinutes, els.inputSeconds].forEach((input) => {
      input.addEventListener('input', onDurationInput);
      input.addEventListener('blur', onDurationInput);
    });
    els.durationPresets.forEach((btn) => {
      btn.addEventListener('click', () => {
        unlockAudio();
        engine.setConfiguredDuration(Number(btn.dataset.duration), { applyNow: true });
        ui.writeDurationInputs(engine.configuredDurationSec);
        engine.start();
        wakeLock.request();
        renderNow();
        persist();
      });
    });

    // Pomodoro
    els.phaseBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        engine.switchPomoPhase(btn.dataset.phase);
        ui.renderPomodoro(engine);
        renderNow();
        persist();
      });
    });
    els.resetCyclesBtn.addEventListener('click', () => {
      engine.resetPomoCycles();
      ui.renderPomodoro(engine);
      persist();
    });
    const onPomoConfig = () => {
      engine.setPomodoroConfig({
        work: Number(els.inputPomoWork.value) * MINUTE,
        shortBreak: Number(els.inputPomoShort.value) * MINUTE,
        longBreak: Number(els.inputPomoLong.value) * MINUTE,
        cyclesPerLongBreak: Number(els.inputPomoCycles.value),
        autoStartNext: els.checkPomoAutoStart.checked
      });
      state.settings.pomodoro = { ...engine.pomodoroConfig };
      ui.renderPomodoro(engine);
      renderNow();
      persist();
    };
    [els.inputPomoWork, els.inputPomoShort, els.inputPomoLong, els.inputPomoCycles]
      .forEach((input) => {
        input.addEventListener('change', onPomoConfig);
        input.addEventListener('blur', onPomoConfig);
      });
    els.checkPomoAutoStart.addEventListener('change', onPomoConfig);

    // Sekundomer
    els.lapBtn.addEventListener('click', () => {
      if (!engine.stopwatch.running) return;
      engine.addLap();
      ui.renderLaps(engine.stopwatch.laps);
      persist();
    });
    els.clearLapsBtn.addEventListener('click', () => {
      engine.clearLaps();
      ui.renderLaps(engine.stopwatch.laps);
      persist();
    });

    // Soat
    els.checkClockShowDate.addEventListener('change', renderNow);

    // Sarlavha
    els.eventTitleInput.addEventListener('input', () => {
      state.settings.eventTitle = els.eventTitleInput.value.trim().slice(0, 60);
      ui.setEventTitle(state.settings.eventTitle);
      persist();
    });

    // Eslatmalar
    els.intervalReminderSelect.addEventListener('change', () => {
      state.settings.intervalReminderMinutes = Number(els.intervalReminderSelect.value) || 0;
      engine.reminders.intervalMinutes = state.settings.intervalReminderMinutes;
      persist();
    });
    els.checkPreEndWarning.addEventListener('change', () => {
      state.settings.preEndWarning = els.checkPreEndWarning.checked;
      engine.reminders.preEndWarning = state.settings.preEndWarning;
      persist();
    });

    // Til / mavzu / shrift
    els.langSelect.addEventListener('change', () => {
      state.settings.lang = els.langSelect.value;
      setLang(state.settings.lang);
      ui.applyLanguage();
      applySettingsToUI();
      renderNow();
      persist();
    });
    els.themeSelect.addEventListener('change', () => {
      state.settings.theme = els.themeSelect.value;
      ui.setTheme(state.settings.theme);
      persist();
    });
    els.fontSelect.addEventListener('change', () => {
      state.settings.font = els.fontSelect.value;
      ui.setFont(state.settings.font);
      persist();
    });

    // Ovoz
    els.alarmSoundSelect.addEventListener('change', () => {
      state.settings.alarmSound = els.alarmSoundSelect.value;
      unlockAudio();
      zenithAudio.playAlarm(state.settings.alarmSound);
      persist();
    });
    els.ambientSoundSelect.addEventListener('change', () => {
      state.settings.ambientSound = els.ambientSoundSelect.value;
      unlockAudio();
      zenithAudio.setAmbient(state.settings.ambientSound);
      persist();
    });
    els.volumeSlider.addEventListener('input', () => {
      state.settings.volume = Number(els.volumeSlider.value);
      els.volumePercent.textContent = `${state.settings.volume}%`;
      zenithAudio.setVolume(state.settings.volume);
      persist();
    });
    els.testSoundBtn.addEventListener('click', () => {
      unlockAudio();
      zenithAudio.playAlarm(state.settings.alarmSound);
    });

    // Ko'rinish sozlamalari
    els.checkShowDays.addEventListener('change', () => {
      state.settings.showDays = els.checkShowDays.checked;
      renderNow();
      persist();
    });
    els.checkAutoRotatePortrait.addEventListener('change', () => {
      state.settings.autoRotatePortrait = els.checkAutoRotatePortrait.checked;
      syncOrientation();
      persist();
    });
    els.checkWakeLock.addEventListener('change', async () => {
      state.settings.wakeLockEnabled = els.checkWakeLock.checked;
      await wakeLock.setEnabled(state.settings.wakeLockEnabled);
      persist();
    });
    els.checkBrowserNotify.addEventListener('change', async () => {
      const wanted = els.checkBrowserNotify.checked;
      if (wanted) {
        // Ruxsat faqat shu yerda so'raladi — sahifaga kirgan zahoti emas
        const perm = await notifications.requestPermission();
        state.settings.browserNotify = perm === 'granted';
        els.checkBrowserNotify.checked = state.settings.browserNotify;
      } else {
        state.settings.browserNotify = false;
      }
      persist();
    });
    els.checkEdgeHover.addEventListener('change', () => {
      state.settings.edgeHoverEnabled = els.checkEdgeHover.checked;
      persist();
    });

    // Ekran
    async function changeFullscreen() {
      ui.closeDrawer({ force: true });
      const active = await toggleFullscreen(shell);
      if (!isOpen() && active) { await exitFullscreen(shell); return; }
      updateFullscreen(active);
    }
    els.fullscreenBtn.addEventListener('click', changeFullscreen);
    els.timerFullscreenTrigger.addEventListener('click', changeFullscreen);
    els.rotateTimerBtn.addEventListener('click', () => {
      if (!isMobileViewport()) return;
      state.settings.isRotated90 = !shell.classList.contains('is-rotated-90');
      ui.setRotated(state.settings.isRotated90);
      persist();
    });
    els.zenModeBtn.addEventListener('click', () => {
      ui.setPinned(false);
      ui.closeDrawer({ force: true });
      ui.enterZen();
    });

    // Statistika
    els.clearStatsBtn.addEventListener('click', () => {
      if (!window.confirm(t('stats.clearConfirm'))) return;
      state.statistics = emptyStatistics();
      ui.renderStats(state.statistics);
      persistNow();
    });

    // Klaviatura
    shell.addEventListener('keydown', (e) => {
      if (e.defaultPrevented) return;
      const tag = e.target.tagName;
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(tag)) {
        if (e.key === 'Escape') {
          e.target.blur();
          if (ui.settingsViewOpen) ui.showTimerView();
          else ui.closeDrawer({ force: true });
        }
        return;
      }
      if (e.key === 'Tab') {
        ui.trapTab(e);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      switch (e.code) {
        case 'Space':
          if (tag === 'BUTTON' || e.target.getAttribute('role') === 'button') return;
          e.preventDefault();
          if (!e.repeat) togglePlayPause();
          break;
        case 'KeyS':
          e.preventDefault();
          if (ui.settingsViewOpen) ui.showTimerView();
          else ui.showSettingsView();
          break;
        case 'KeyF':
          e.preventDefault();
          changeFullscreen();
          break;
        case 'KeyP':
          e.preventDefault();
          ui.setPinned(!ui.isPinned);
          break;
        case 'KeyR':
          e.preventDefault();
          resetCurrent();
          break;
        case 'KeyL':
          if (engine.mode === MODES.STOPWATCH && engine.stopwatch.running) {
            e.preventDefault();
            engine.addLap();
            ui.renderLaps(engine.stopwatch.laps);
            persist();
          }
          break;
        case 'Escape':
          if (ui.settingsViewOpen) ui.showTimerView();
          else ui.closeDrawer({ force: true });
          break;
        default:
          break;
      }
    });

    // Oyna va ko'rinish holati
    const onResize = debounce(() => { if (isOpen() && !signal.aborted) syncOrientation(); }, RESIZE_DEBOUNCE_MS);
    window.addEventListener('resize', onResize, { signal });
    window.addEventListener('orientationchange', () => {
      setTimeout(() => { if (isOpen() && !signal.aborted) syncOrientation(); }, ORIENTATION_SETTLE_MS);
    }, { signal });
    onFullscreenChange(() => updateFullscreen(isFullscreen(shell)), signal);
    window.addEventListener('yordamchi:timer-bridge-ready', enterAndroidFullscreen, { signal });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      zenithAudio.resumeIfNeeded();
      if (isOpen() && engine.isRunning) wakeLock.reacquire();
      tick();
    }, { signal });

    const flush = () => { if (isCurrentUser()) storage.flush(snapshot()); };
    window.addEventListener('beforeunload', flush, { signal });
    window.addEventListener('pagehide', flush, { signal });
  }

  function updateFullscreen(active) {
    ui.setFullscreenActive(active);
    if (active !== fullscreen) {
      fullscreen = active;
      showFullscreenControls(!active);
    }
    if (isOpen()) onFullscreen(active);
  }

  function showFullscreenControls(visible) {
    clearTimeout(controlsTimeout);
    controlsHidden = fullscreen && !visible;
    shell.classList.toggle('timer-controls-hidden', controlsHidden);
    if (isOpen()) onControlsHidden(controlsHidden);
    window.YordamchiShell?.setTimerSystemBars?.(controlsHidden, fullscreen);
    if (fullscreen && visible) {
      controlsTimeout = setTimeout(() => showFullscreenControls(ui.drawerOpen), 4000);
    }
  }

  async function enterAndroidFullscreen() {
    const bridge = window.YordamchiShell;
    if (!isOpen() || fullscreen || bridge?.platform !== 'android' || !bridge.setTimerSystemBars) return;
    await enterFullscreen(shell);
    if (isOpen()) updateFullscreen(true);
  }

  function activate() {
    updateFullscreen(isFullscreen(shell));
    void enterAndroidFullscreen();
    syncOrientation();
    ui.resetIdle();
    shell.focus({ preventScroll: true });
    if (engine.isRunning) wakeLock.request();
    tick();
    loopRaf();
  }

  function deactivate() {
    if (isCurrentUser()) storage.flush(snapshot());
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
    if (isFullscreen(shell)) void exitFullscreen(shell);
    if (fullscreen) updateFullscreen(false);
    void wakeLock.release();
  }

  function destroy() {
    if (isFullscreen(shell)) void exitFullscreen(shell);
    if (fullscreen) updateFullscreen(false);
    clearInterval(intervalId);
    if (rafId !== null) cancelAnimationFrame(rafId);
    clearTimeout(ui.idleTimer);
    clearTimeout(ui.toastTimer);
    if (isCurrentUser()) storage.flush(snapshot());
    listeners.abort();
    zenithAudio.pendingAmbient = null;
    zenithAudio.stopAmbient();
    void wakeLock.release();
  }

  /* ------------------------------------------------------------------- init */

  function init() {
    engine.setPomodoroConfig(state.settings.pomodoro);
    const restored = engine.restore(state.timerState);

    applySettingsToUI();
    wireEvents();
    ui.resetIdle();
    renderNow();
    startLoops();

    if (state.settings.ambientSound !== 'none') {
      // Avtoijro siyosati: birinchi bosishda yoqiladi
      zenithAudio.pendingAmbient = state.settings.ambientSound;
    }
    if (restored.missedFinish) {
      ui.showToast(t('reminder.missedFinish'));
    }

  }

  init();
  return { activate, deactivate, destroy };
}
