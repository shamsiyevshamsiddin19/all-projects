/**
 * Brauzer platformasi bilan ishlash: to'liq ekran, WakeLock, orientatsiya, bildirishnomalar.
 * Har bir imkoniyat yo'q bo'lsa ham ilova ishlashda davom etadi.
 */
import { MOBILE_MAX_WIDTH } from './constants.js';

/* ------------------------------------------------------------- to'liq ekran */

function fullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement;
}

export function isFullscreen(el) {
  return fullscreenElement() === document.documentElement ||
    el.classList.contains('mobile-pseudo-fullscreen');
}

export async function enterFullscreen(el) {
  const page = document.documentElement;
  const request = page.requestFullscreen || page.webkitRequestFullscreen;
  if (request && !window.YordamchiShell?.setTimerSystemBars) {
    try {
      await request.call(page);
      return true;
    } catch { /* Pseudo-fullscreen for WebViews without the API. */ }
  }
  el.classList.add('mobile-pseudo-fullscreen');
  return true;
}

export async function exitFullscreen(el) {
  el.classList.remove('mobile-pseudo-fullscreen');
  if (!isFullscreen(el)) return;
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  try { if (exit) await exit.call(document); } catch { /* Already exited. */ }
}

export async function toggleFullscreen(el) {
  if (isFullscreen(el)) {
    await exitFullscreen(el);
    return false;
  }
  return enterFullscreen(el);
}

export function onFullscreenChange(handler, signal) {
  ['fullscreenchange', 'webkitfullscreenchange']
    .forEach((event) => document.addEventListener(event, handler, { signal }));
}

/* ------------------------------------------------------------------ WakeLock */

export class WakeLockManager {
  constructor() {
    this.sentinel = null;
    this.enabled = false;
    this.supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  }

  /** Foydalanuvchi harakatidan keyin chaqirilsin — aks holda brauzer rad etadi */
  async request() {
    if (!this.supported || !this.enabled) return false;
    if (this.sentinel && !this.sentinel.released) return true;
    try {
      this.sentinel = await navigator.wakeLock.request('screen');
      this.sentinel.addEventListener?.('release', () => { this.sentinel = null; });
      return true;
    } catch {
      this.sentinel = null;
      return false;
    }
  }

  async release() {
    if (!this.sentinel) return;
    try { await this.sentinel.release(); } catch { /* allaqachon bo'shatilgan */ }
    this.sentinel = null;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (this.enabled) return this.request();
    return this.release();
  }

  /** Sahifa yashirinib qaytganda tizim lock'ni bekor qiladi — qayta so'raymiz */
  async reacquire() {
    if (!this.enabled) return false;
    this.sentinel = null;
    return this.request();
  }
}

/* ------------------------------------------------------------- orientatsiya */

/** Haqiqiy mobil qurilmami? (touch-ekranli noutbuk mobil deb hisoblanmaydi) */
export function isMobileViewport() {
  if (typeof window === 'undefined') return false;
  const coarse = typeof window.matchMedia === 'function'
    ? window.matchMedia('(pointer: coarse)').matches
    : false;
  const narrow = window.innerWidth <= MOBILE_MAX_WIDTH;
  return coarse && narrow;
}

export function isPortrait() {
  if (typeof window === 'undefined') return false;
  return window.innerHeight > window.innerWidth;
}

/* ---------------------------------------------------------- bildirishnomalar */

export const notifications = {
  get supported() {
    return typeof window !== 'undefined' && 'Notification' in window;
  },
  get permission() {
    return this.supported ? Notification.permission : 'unsupported';
  },
  /** Faqat foydalanuvchi sozlamani yoqqanda chaqiriladi */
  async requestPermission() {
    if (!this.supported || Notification.permission !== 'default') return this.permission;
    try {
      return await Notification.requestPermission();
    } catch {
      return this.permission;
    }
  },
  show(title, body) {
    if (!this.supported || Notification.permission !== 'granted') return false;
    try {
      new Notification(title, { body, tag: 'zenith-timer', renotify: false });
      return true;
    } catch {
      return false;
    }
  }
};

/* ------------------------------------------------------------------ yordamchi */

export function debounce(fn, waitMs) {
  let timer = null;
  return (...args) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; fn(...args); }, waitMs);
  };
}

export function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
