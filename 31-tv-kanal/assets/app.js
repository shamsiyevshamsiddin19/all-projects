(function () {
  "use strict";
  const get = id => document.getElementById(id);
  const screen = get("player");
  const video = get("html-player");
  const hud = get("hud");
  const drawer = get("drawer");
  const list = get("list");
  const search = get("search");
  const volume = get("volume");
  const tabs = Array.from(get("tabs").querySelectorAll("button"));
  const native = window.webapis && window.webapis.avplay;
  const player = TVPlayer.create(get("av-player"), video, updateState);
  const pad = value => String(value).padStart(2, "0");
  const text = (id, value) => { get(id).textContent = value; };
  const click = (id, fn) => get(id).addEventListener("click", fn);
  const favorites = new Set([].concat(read("favorites", [])));
  const profiles = Object.keys(TVStream.profiles);
  const buffers = [0, 30, 45, 60];
  let profile = read("profile", read("saver", true) === false ? "balanced" : "economy");
  if (!profiles.includes(profile)) profile = "economy";
  let saver = profile === "economy";
  let weakLink = TVStream.limited(navigator.connection);
  let buffer = read("buffer", 0);
  if (!buffers.includes(buffer)) buffer = 0;
  let generation = 0;
  let prepareTimer, hoverTimer, switchTimer, pendingPlan;
  const plans = new WeakMap();
  const warming = new Map();
  let direction = 1;
  const adaptive = !native && !!window.MediaSource;
  let channels = [];
  let current;
  let previous;
  let state = "loading";
  let sourceIndex = 0;
  let bufferingTimer;
  let filter = "countries";
  const failures = new Map();
  const lastWorking = new Map();
  const sections = { countries: [], categories: [] };
  let activeGroup = null;
  let restrictedRequest;
  const adultGroup = { code: "adult", name: "18+", channels: [] };
  let groupQuery = "";
  let mode = "";
  let digits = "";
  let hideTimer, osdTimer, numberTimer;
  let selectedAction = null;
  let historyOpen = false;

  function read(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem("mening-tv:" + key));
      return value === null ? fallback : value;
    } catch (error) { return fallback; }
  }

  function save(key, value) {
    try { localStorage.setItem("mening-tv:" + key, JSON.stringify(value)); }
    catch (error) { /* Saqlash cheklangan brauzerda seans davom etadi. */ }
  }

  function showMessage(value, delay = 1500) {
    clearTimeout(osdTimer);
    text("osd", value);
    get("osd").hidden = false;
    osdTimer = setTimeout(() => { get("osd").hidden = true; }, delay);
  }

  // Pult bilan tanlangan tugma panel yopilganda yashirin fokusda qolmaydi.
  function resetFocus() {
    if (selectedAction) selectedAction.classList.remove("remote-focus");
    selectedAction = null;
    screen.focus({ preventScroll: true });
  }

  function hide() {
    clearTimeout(hideTimer);
    hud.classList.add("concealed");
    hud.setAttribute("aria-hidden", "true");
    if (!mode) {
      screen.classList.add("clean");
      resetFocus();
    }
  }

  function reveal() {
    if (mode) return;
    clearTimeout(hideTimer);
    updateReserve();
    hud.classList.remove("concealed");
    hud.removeAttribute("aria-hidden");
    screen.classList.remove("clean");
    if (state === "playing" || state === "buffering") hideTimer = setTimeout(hide, 5500);
  }

  function updateQuality() {
    const height = video.videoHeight;
    get("quality").hidden = !height || native || state === "error" || state === "loading";
    text("quality", height + "p");
  }

  // Mahalliy server katta dastur jadvalini yuklayotganda videoga ustunlik beradi.
  function signalSaver() {
    if ((!saver && !weakLink) || !adaptive || location.protocol === "file:" || state === "paused" || state === "error") return;
    TVAccess.signal("watching");
  }

  function updateModeLabel() {
    const effective = weakLink ? "economy" : profile;
    const label = TVStream.profiles[effective].label;
    const detail = weakLink ? " · Sust internet" : "";
    const button = get("saver");
    button.dataset.profile = effective;
    button.setAttribute("aria-label", "Sifat rejimi · " + label + detail);
    button.title = label + detail + " (Q)";
    text("mode-label", label);
  }

  function applyMode() {
    updateModeLabel();
    get("saver").hidden = get("buffer").hidden = !adaptive;
    text("buffer-label", buffer ? buffer + " s" : "Avto");
    get("buffer").setAttribute("aria-label", "Efir zaxirasi · " + (buffer ? buffer + " soniya" : "Avto"));
    player.configure(profile, buffer);
    signalSaver();
  }

  function toggleSaver() {
    if (!adaptive) return;
    profile = profiles[(profiles.indexOf(profile) + 1) % profiles.length];
    saver = profile === "economy";
    save("profile", profile);
    applyMode();
    if (state === "error") tune(current);
    const hint = { economy: "Eng past sifat", balanced: "Tezlikka mos sifat", high: "Yuqori sifatga ustunlik" };
    const note = weakLink && !saver ? "Internet yaxshilanganda · " + TVStream.profiles[profile].label :
      TVStream.profiles[profile].label + " · " + hint[profile];
    showMessage(note, 2200);
    reveal();
  }

  function toggleBuffer() {
    if (!adaptive) return;
    buffer = buffers[(buffers.indexOf(buffer) + 1) % buffers.length];
    save("buffer", buffer);
    applyMode();
    showMessage(buffer ? "Zaxira · " + buffer + " soniya" : "Avto · Tarmoqqa mos zaxira", 1800);
    reveal();
  }

  function canPrepare() {
    return state === "playing" && !document.hidden && navigator.onLine !== false &&
      !weakLink && !TVStream.limited(navigator.connection) &&
      (!adaptive || TVStream.seconds(video) >= 4);
  }

  function cancelPreparation() {
    clearTimeout(prepareTimer);
    clearTimeout(hoverTimer);
    for (const request of warming.values()) request.abort();
    warming.clear();
  }

  function warm(channel) {
    if (!canPrepare() || !channel || channel.category === "adult" || channel === current || !Number.isInteger(channel.relay) ||
        channel.device.includes(channel.order[0] ?? 0) ||
        warming.size >= 2 || warming.has(channel) || plans.get(channel)?.expires > Date.now()) return;
    const request = TVAccess.get("media/warm/" + channel.relay);
    warming.set(channel, request);
    request.timeout = 2600;
    request.responseType = "json";
    request.onloadend = () => {
      if (warming.get(channel) !== request) return;
      warming.delete(channel);
      const plan = request.response;
      if (request.status === 200 && Array.isArray(plan?.order) && plan.order.length) {
        plans.set(channel, { ...plan, expires: Date.now() + 20000 });
      }
    };
    request.send();
  }

  function prepareNext() {
    clearTimeout(prepareTimer);
    if (!current || current.category === "adult" || !Number.isInteger(current.relay) || channels.length < 2) return;
    const neighbor = step => channels[(current.number - 1 + step + channels.length) % channels.length];
    prepareTimer = setTimeout(() => {
      if (!canPrepare()) return;
      warm(neighbor(direction));
      if (channels.length > 2) prepareTimer = setTimeout(() => warm(neighbor(-direction)), 400);
    }, 400);
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) cancelPreparation();
    else if (state === "playing") prepareNext();
  });
  window.addEventListener("offline", cancelPreparation);

  function monitor() {
    if (!current || !Number.isInteger(current.relay) || document.hidden ||
        state !== "playing" || navigator.onLine === false) return;
    if (!canPrepare()) return;
    if (current.backups.length) TVAccess.signal("media/plan/" + current.relay);
    prepareNext();
  }

  function updateReserve() {
    const seconds = Math.floor(TVStream.seconds(video));
    get("reserve").hidden = !adaptive || state !== "playing" || seconds < 1;
    text("reserve", "Zaxira " + seconds + " s");
  }

  // Kutish paytida faqat indikator ko‘rinadi. Holat matnini ekran o‘quvchisi o‘qiydi.
  function showPending(label) {
    get("indication").classList.add("pending");
    get("indication").hidden = get("spinner").hidden = false;
    get("retry").hidden = get("live").hidden = true;
    text("message", "");
    get("spinner").setAttribute("aria-label", label);
  }

  function updateState(value, amount, target) {
    if (value === "source") {
      sourceIndex = amount;
      get("source").hidden = target < 2;
      get("source").setAttribute("aria-label", "Manbani almashtirish, " + (amount + 1) + "/" + target);
      return;
    }
    if (value === "network") {
      weakLink = amount;
      updateModeLabel();
      if (weakLink) cancelPreparation();
      else if (state === "playing") prepareNext();
      return;
    }
    get("start-now").hidden = value !== "reserve" || amount < 1;
    if (value !== "reserve") {
      get("spinner").style.removeProperty("--filled");
      get("spinner").removeAttribute("aria-valuenow");
    }
    if (value === "reserve") {
      clearTimeout(bufferingTimer);
      showPending("Efir zaxirasi tayyorlanmoqda");
      const percent = Math.min(100, Math.round(100 * amount / target));
      get("spinner").style.setProperty("--filled", percent + "%");
      get("spinner").setAttribute("aria-valuenow", String(percent));
      return;
    }
    if (current && value === "error" && navigator.onLine !== false) {
      failures.set(current.id, Date.now() + 900000);
      lastWorking.delete(current.id);
    }
    if (value === "playing" && current) {
      failures.delete(current.id);
      lastWorking.set(current.id, sourceIndex);
    }
    if (value === "playing") prepareNext();
    else cancelPreparation();
    if (["playing", "paused", "error"].includes(value)) screen.classList.remove("tuning");
    const before = state;
    state = value;
    updateReserve();
    clearTimeout(bufferingTimer);
    // Tarmoq qisqa uzilsa, pult paneli o‘z-o‘zidan qayta ochilmasin.
    if (value === "buffering") {
      bufferingTimer = setTimeout(() => showPending("Efir yuklanmoqda"), 1200);
      return;
    }
    if (value === "loading" || value === "reconnecting") {
      showPending(amount || "Efir ochilmoqda");
      updateQuality();
      if (value === "loading") reveal();
      return;
    }
    const error = value === "error";
    const paused = value === "paused";
    if (value === "playing" && current && current.category !== "adult" && before !== "buffering") save("last", current.id);
    get("indication").classList.remove("pending");
    get("indication").hidden = !error;
    get("spinner").hidden = true;
    get("retry").hidden = !error;
    text("message", error ? (amount || "Efirni ochib bo‘lmadi") : "");
    get("live").hidden = false;
    text("state", { playing: "JONLI EFIR", paused: "PAUZA", error: "EFIR UZILDI" }[value]);
    get("live").classList.toggle("inactive", value !== "playing");
    setIcon(get("play"), paused || error ? "play" : "pause");
    const action = error ? "Qayta urinish" : paused ? "Davom ettirish" : "Pauza";
    get("play").setAttribute("aria-label", action);
    get("play").title = action + " (Space)";
    updateQuality();
    if (value !== "playing" || (before !== "buffering" && before !== "playing")) reveal();
  }

  function syncFavorite() {
    get("favorite").hidden = current.category === "adult";
    const saved = favorites.has(current.id);
    get("favorite").setAttribute("aria-pressed", String(saved));
    get("favorite").setAttribute("aria-label", saved ? "Sevimlilardan olish" : "Sevimlilarga qo‘shish");
  }

  function setFavorite(channel) {
    if (favorites.has(channel.id)) favorites.delete(channel.id);
    else favorites.add(channel.id);
    save("favorites", Array.from(favorites));
    if (current === channel) syncFavorite();
  }

  function toggleFavorite() {
    if (!current || current.category === "adult") return;
    setFavorite(current);
    showMessage(favorites.has(current.id) ? "Sevimlilarga qo‘shildi" : "Sevimlilardan olindi");
    reveal();
  }

  function transition() {
    if (native || screen.classList.contains("tuning")) return;
    const canvas = get("transition");
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (video.readyState >= 2 && video.videoWidth) {
        // Rangli fon uchun kichik nusxa. Kadr saqlanmaydi va tarmoqqa yuborilmaydi.
        try {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          ctx.fillStyle = "rgba(5, 9, 16, .79)";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        } catch (error) { /* Tasvir olinmasa odatiy fon qoladi. */ }
      }
    }
    screen.classList.add("tuning");
  }

  function tune(channel, scrolling = false) {
    if (!channel) return;
    if (mode) closeDrawer();
    cancelDigits();
    resetFocus();
    if (current !== channel && current?.category !== "adult") previous = current;
    current = channel;
    text("number", pad(channel.number));
    text("name", channel.name);
    text("language", channel.group === "world" ? TVPlaylist.countryName(channel.country) :
      channel.group === "uz" ? "O‘zbekcha" : "Ruscha");
    document.title = channel.name + " · Mening TV";
    syncFavorite();
    begin(channel, null, scrolling);
  }

  function begin(channel, selected, scrolling = false) {
    const token = ++generation;
    transition();
    cancelPreparation();
    clearTimeout(switchTimer);
    if (pendingPlan) pendingPlan.abort();
    pendingPlan = null;
    if (!selected) guide.tune(scrolling ? null : channel);
    if (!scrolling) {
      switchTimer = null;
      return resolveSource(channel, selected, token);
    }

    // Raqam va nom darhol o‘zgaradi, tez bosilganda faqat oxirgi efir ochiladi.
    if (!switchTimer) player.stop();
    get("source").hidden = true;
    updateState("loading");
    switchTimer = setTimeout(() => {
      switchTimer = null;
      if (token !== generation) return;
      guide.tune(channel);
      resolveSource(channel, selected, token);
    }, 75);
  }

  function resolveSource(channel, selected, token) {
    const open = (index, unavailable, order = channel.order) => {
      if (token !== generation) return;
      pendingPlan = null;
      const urls = [channel.url, ...channel.backups];
      player.play(channel.url, channel.backups, selected, channel.relay, urls[index],
        unavailable, channel.group, channel.localSources, order, channel.device);
    };
    const prepared = plans.get(channel);
    plans.delete(channel);
    if (!selected && lastWorking.has(channel.id)) {
      const index = lastWorking.get(channel.id);
      if (index <= channel.backups.length && !prepared?.unavailable?.includes(index)) return open(index);
    }
    if (selected || !Number.isInteger(channel.relay) || !channel.backups.length ||
        navigator.onLine === false) return open(0);
    // Serverning hududi va qurilma tarmog‘i farq qilishi mumkin.
    if (channel.order.length) {
      const blocked = prepared?.expires > Date.now() ?
        (prepared.unavailable || []).filter(i => !channel.device.includes(i)) : [];
      return open(channel.order[0], blocked);
    }
    if (prepared?.expires > Date.now()) return open(prepared.order[0], prepared.unavailable, prepared.order);
    player.stop();
    get("source").hidden = true;
    updateState("loading", "Manbalar tekshirilmoqda…");
    const plan = pendingPlan = TVAccess.get("media/plan/" + channel.relay);
    plan.timeout = 260;
    plan.responseType = "json";
    plan.onloadend = () => {
      if (Array.isArray(plan.response?.order)) open(plan.response.order[0], plan.response.unavailable, plan.response.order);
      else open(0);
    };
    plan.send();
  }

  function switchSource() {
    if (!current || !current.backups.length) return;
    const sources = [current.url, ...current.backups];
    resetFocus();
    begin(current, sources[(sourceIndex + 1) % sources.length]);
  }

  function zap(delta) {
    if (!current) return;
    direction = delta;
    let index = current.category === "adult" ? (previous?.number || 1) - 1 - delta : current.number - 1;
    for (let step = 0; step < channels.length; step++) {
      index = (index + delta + channels.length) % channels.length;
      if (!(failures.get(channels[index].id) > Date.now())) break;
    }
    tune(channels[index], true);
  }

  function cancelDigits() {
    clearTimeout(numberTimer);
    if (digits) get("osd").hidden = true;
    digits = "";
  }

  function commitDigits() {
    const target = channels[Number(digits) - 1];
    cancelDigits();
    if (target) tune(target);
    else showMessage("Bunday kanal yo‘q");
  }

  function numberKey(key) {
    clearTimeout(numberTimer);
    digits += key;
    showMessage(digits, 2000);
    if (digits.length >= String(channels.length).length) commitDigits();
    else numberTimer = setTimeout(commitDigits, 1400);
  }

  function playPause() {
    if (state === "error") tune(current);
    else if (["playing", "paused"].includes(state)) player.toggle();
    reveal();
  }

  // Ovoz paneli haqiqiy video balandligi bilan sinxronlashadi.
  function syncSound() {
    const value = video.muted ? 0 : Math.round(video.volume * 100);
    setIcon(get("mute"), value ? "volume" : "silent");
    get("mute").setAttribute("aria-label", value ? "Ovozni o‘chirish" : "Ovozni yoqish");
    volume.value = value;
    volume.style.setProperty("--level", value + "%");
  }

  function setVolume(value) {
    video.volume = Math.min(1, Math.max(0, value / 100));
    video.muted = video.volume === 0;
    save("volume", video.volume);
    syncSound();
    reveal();
    showMessage("Ovoz  " + volume.value + "%", 1100);
  }

  function mute() {
    if (!video.volume) video.volume = .5;
    video.muted = !video.muted;
    syncSound();
    showMessage(video.muted ? "Ovoz o‘chirilgan" : "Ovoz  " + volume.value + "%");
    reveal();
  }

  function fullscreen() {
    try {
      const result = document.fullscreenElement ? document.exitFullscreen() : screen.requestFullscreen();
      if (result) result.catch(() => showMessage("To‘liq ekran uchun F11 tugmasini bosing"));
    } catch (error) { showMessage("Brauzerda to‘liq ekran mavjud emas"); }
    reveal();
  }

  function tick() {
    const now = new Date();
    const months = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
    text("clock", now.toTimeString().slice(0, 5));
    text("date", now.getDate() + "-" + months[now.getMonth()]);
    guide.paint();
    if (mode === "schedule" && list.childElementCount !== guide.upcoming().length) renderGuide();
  }

  // Qidiruv yoki til filtri kanalning doimiy raqamini o‘zgartirmaydi.
  function makeRow(number, title, active) {
    const row = document.createElement("button");
    row.className = "entry";
    if (active) row.setAttribute("aria-current", "true");
    const label = document.createElement("small");
    label.textContent = number;
    const name = document.createElement("span");
    name.className = "entry-title";
    name.textContent = title;
    row.append(label, name);
    return row;
  }

  function focusRow(node) {
    if (!node) return;
    if (node.classList.contains("channel-line")) node = node.firstElementChild;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: "nearest" });
  }

  function groupRow(group) {
    const row = document.createElement("button");
    const isCategory = filter === "categories";
    row.className = "entry " + (isCategory ? "category-row" : "country-row");
    row.dataset[isCategory ? "category" : "country"] = group.code;
    const flag = document.createElement("span");
    flag.className = "flag";
    flag.setAttribute("aria-hidden", "true");
    if (isCategory) setIcon(flag, group.code);
    else if (group.code === "ZZ") setIcon(flag, "globe");
    else flag.textContent = Array.from(group.code, letter =>
      String.fromCodePoint(127397 + letter.charCodeAt(0))).join("");
    const label = document.createElement("span");
    label.className = "entry-title";
    label.textContent = group.name;
    const count = document.createElement("span");
    count.className = "country-count";
    count.textContent = group === adultGroup ? "Alohida" : group.channels.length + " ta kanal";
    const arrow = document.createElement("span");
    setIcon(arrow, "nextPage");
    row.append(flag, label, count, arrow);
    row.onclick = () => {
      groupQuery = search.value;
      activeGroup = group;
      search.value = "";
      if (group === adultGroup) {
        get("country-back").hidden = false;
        text("drawer-title", group.name);
        return showAdultChannels();
      }
      renderList(true);
    };
    return row;
  }

  // Alohida bo‘lim faqat foydalanuvchi uni tanlaganda yuklanadi.
  function showAdultChannels() {
    if (restrictedRequest) return;
    search.placeholder = "Kanal nomi";
    search.setAttribute("aria-label", "18+ kanallarini qidirish");
    const request = restrictedRequest = TVAccess.get("data/kanallar.m3u?view=adult");
    request.timeout = 15000;
    get("empty-list").hidden = true;
    get("clear-search").hidden = true;
    text("count", "18+");
    list.textContent = "";
    request.onloadend = () => {
      if (restrictedRequest !== request) return;
      restrictedRequest = null;
      if (mode !== "channels" || activeGroup !== adultGroup) return;
      const result = request.status === 200 ? TVPlaylist.parse(request.responseText) : [];
      adultGroup.channels = result.filter(channel =>
        channel.category === "adult" && Number.isInteger(channel.route));
      adultGroup.channels.forEach((channel, i) => {
        channel.relay = channel.route;
        channel.number = channels.length + i + 1;
      });
      if (adultGroup.channels.length) renderList(true);
      else {
        text("count", request.status === 200 ? "Hozircha kanal yo‘q" : "Ro‘yxatni yuklab bo‘lmadi");
        const retry = makeRow("", "Qayta urinish", false);
        retry.onclick = showAdultChannels;
        list.appendChild(retry);
        focusRow(retry);
      }
    };
    request.send();
  }

  function clearAdultGroup() {
    const request = restrictedRequest;
    restrictedRequest = null;
    if (request) request.abort();
    adultGroup.channels = [];
    if (activeGroup === adultGroup) {
      list.textContent = "";
      activeGroup = null;
    }
  }

  function returnToGroups() {
    if (mode !== "channels" || !activeGroup) return false;
    const code = activeGroup.code;
    clearAdultGroup();
    activeGroup = null;
    search.value = groupQuery;
    renderList();
    const key = filter === "categories" ? "category" : "country";
    const row = Array.from(list.children).find(item => item.dataset[key] === code);
    focusRow(row || list.firstElementChild || search);
    return true;
  }

  function renderList(focus = false, pageOffset = null) {
    if (activeGroup === adultGroup && restrictedRequest) return;
    const query = TVPlaylist.searchKey(search.value);
    get("clear-search").hidden = !search.value;
    get("empty-list").hidden = true;
    get("on-air").hidden = current.category === "adult" || !channels.includes(current);
    text("station-link", current.name);
    get("on-air").title = "Joriy kanal · " + current.name;
    get("on-air").setAttribute("aria-label", get("on-air").title);
    get("key-hint").hidden = !!query;
    drawer.dataset.section = filter;
    drawer.classList.toggle("inside-group", !!activeGroup);
    const selecting = !!sections[filter] && !activeGroup;
    const isCategory = filter === "categories";
    const title = isCategory ? "Toifalar" : "Davlatlar";
    const noun = isCategory ? "Toifa" : "Davlat";
    const prompt = selecting ? (isCategory ? "Toifa qidirish" : "Davlat yoki kanal qidirish") : "Kanal nomi yoki raqami";
    search.placeholder = prompt;
    search.setAttribute("aria-label", selecting ? prompt : "Kanal qidirish");
    get("country-back").hidden = !activeGroup;
    get("country-back").setAttribute("aria-label", title + "ga qaytish");
    text("drawer-title", selecting ? title : activeGroup ? activeGroup.name :
      filter === "favorites" ? "Sevimlilar" : "Kanallar");
    search.setAttribute("aria-label", search.placeholder);
    tabs.forEach(tab => tab.setAttribute("aria-pressed", String(tab.dataset.filter === filter)));
    const globalSearch = selecting && query && filter === "countries";
    if (selecting) {
      const groups = sections[filter].filter(group => TVPlaylist.searchKey(group.name).includes(query)
        || (!isCategory && group.code !== "ZZ" && group.code.toLowerCase() === query));
      const total = groups.reduce((sum, group) => sum + group.channels.length, 0);
      const known = groups.filter(group => group.code !== "ZZ").length;
      text("count", !groups.length ? noun + " topilmadi" :
        (known ? known + " ta " + noun.toLowerCase() + " · " : "") + total + " ta kanal");
      list.textContent = "";
      groups.forEach(group => list.appendChild(groupRow(group)));
      if (!groups.length && !globalSearch) return showEmpty(true, focus);
      if (globalSearch) {
        const matches = TVPlaylist.findChannels(channels, query);
        if (matches.length) {
          text("count", groups.length + " ta davlat · " + matches.length + " ta mos kanal");
          renderChannels(matches, focus, pageOffset, true);
          return;
        }
      }
      if (!groups.length) return showEmpty(true, focus);
      list.scrollTop = 0;
      if (focus) focusRow(list.firstElementChild || search);
      return;
    }
    const source = activeGroup ? activeGroup.channels : channels.filter(item =>
      filter === "favorites" ? favorites.has(item.id) : item.group === filter);
    const results = TVPlaylist.findChannels(source, query);
    if (!results.length) return showEmpty(!!query, focus);
    text("count", results.length + " ta kanal");
    renderChannels(results, focus, pageOffset);
  }

  function clearSearch() {
    search.value = "";
    renderList();
    search.focus();
  }

  function showEmpty(query, focus) {
    list.textContent = "";
    text("count", "");
    get("empty-list").hidden = false;
    setIcon(get("empty-icon"), query ? "search" : "star");
    text("empty-label", query ? "Natija topilmadi" : "Sevimli kanal yo‘q");
    text("empty-action", query ? "Qidiruvni tozalash" : "Kanallarni ko‘rish");
    get("empty-action").onclick = query ? clearSearch : () => {
      tabs.find(tab => tab.dataset.filter === "countries").click();
      focusRow(list.firstElementChild);
    };
    if (focus) focusRow(get("empty-action"));
  }

  function jumpToCurrent() {
    clearAdultGroup();
    filter = "countries";
    search.value = groupQuery = "";
    activeGroup = sections.countries.find(group => group.channels.includes(current));
    renderList(true);
  }

  function channelRow(item, row) {
    const line = document.createElement("div");
    line.className = "channel-line";
    line.appendChild(row);
    if (item.category === "adult") return line;
    const star = document.createElement("button");
    star.className = "row-star";
    setIcon(star, "star");
    const sync = () => {
      const selected = favorites.has(item.id);
      const action = selected ? "Sevimlilardan olish" : "Sevimlilarga qo‘shish";
      star.setAttribute("aria-pressed", String(selected));
      star.setAttribute("aria-label", item.name + " · " + action);
      star.title = action;
    };
    star.onclick = () => {
      setFavorite(item);
      sync();
      if (filter === "favorites") {
        const index = Array.from(list.children).indexOf(line);
        renderList(false, Number(list.dataset.offset) || 0);
        focusRow(list.children[index] || list.lastElementChild || get("empty-action"));
      }
    };
    sync();
    line.appendChild(star);
    return line;
  }

  function renderChannels(results, focus, pageOffset, append = false) {
    if (!append) list.textContent = "";
    const fragment = document.createDocumentFragment();
    const pageSize = 100;
    const chosen = focus ? results.indexOf(current) : -1;
    const offset = Math.min(Math.floor((results.length - 1) / pageSize) * pageSize,
      pageOffset ?? Math.max(0, Math.floor(chosen / pageSize) * pageSize));
    list.dataset.offset = offset;
    const page = (start, label) => {
      const button = makeRow("", label, false);
      button.classList.add("page-link");
      button.querySelector("small").textContent = start + 1 + "–" + Math.min(start + pageSize, results.length);
      button.onclick = () => {
        renderList(false, start);
        const first = list.querySelector(".channel-line .entry");
        focusRow(first || search);
      };
      fragment.appendChild(button);
    };
    if (results.length > pageSize) {
      const first = offset + 1;
      const last = Math.min(offset + pageSize, results.length);
      text("count", first + "–" + last + " / " + results.length + " ta kanal");
    }
    if (offset) page(offset - pageSize, "Oldingi kanallar");
    results.slice(offset, offset + pageSize).forEach(item => {
      const row = makeRow(pad(item.number), item.name, item === current);
      if (append) {
        const origin = document.createElement("span");
        origin.className = "country-count";
        origin.textContent = TVPlaylist.countryName(item.country);
        row.appendChild(origin);
      }
      if (failures.get(item.id) > Date.now()) {
        const flag = document.createElement("span");
        flag.className = "failed-source";
        flag.textContent = "!";
        flag.title = "So‘nggi urinishda efir ochilmadi";
        flag.setAttribute("aria-label", flag.title);
        row.appendChild(flag);
      }
      if (item.category !== "adult" && item.logo && !saver) {
        const image = new Image();
        image.loading = "lazy";
        image.alt = "";
        image.onload = () => image.classList.add("ready");
        image.onerror = () => image.remove();
        image.src = item.logo;
        row.insertBefore(image, row.querySelector(".entry-title"));
      }
      row.onmouseenter = row.onfocus = () => {
        clearTimeout(hoverTimer);
        hoverTimer = setTimeout(() => { if (mode && row.isConnected) warm(item); }, 220);
      };
      row.onmouseleave = row.onblur = () => clearTimeout(hoverTimer);
      row.onclick = () => item === current && state !== "error" ? closeDrawer() : tune(item);
      fragment.appendChild(channelRow(item, row));
    });
    if (offset + pageSize < results.length) page(offset + pageSize, "Keyingi kanallar");
    list.appendChild(fragment);
    list.scrollTop = 0;
    if (focus) focusRow(list.querySelector("[aria-current]") || list.firstElementChild || search);
  }

  function renderGuide() {
    if (mode !== "schedule") return;
    const position = Array.from(list.children).indexOf(document.activeElement);
    const entries = guide.upcoming();
    text("count", current.name);
    get("key-hint").hidden = true;
    get("empty-list").hidden = !!entries.length;
    if (!entries.length) {
      list.textContent = "";
      setIcon(get("empty-icon"), "guide");
      text("empty-label", "Dastur jadvali mavjud emas");
      text("empty-action", "Efirga qaytish");
      get("empty-action").onclick = closeDrawer;
      focusRow(get("empty-action"));
      return;
    }
    list.textContent = "";
    entries.forEach(([start, stop, title]) => {
      const row = makeRow(guide.time(start), title, start <= Date.now() / 1000);
      row.onclick = () => {
        if (start <= Date.now() / 1000) closeDrawer();
        else showMessage(guide.time(start) + " – " + guide.time(stop));
      };
      list.appendChild(row);
    });
    focusRow(list.children[position] || list.firstElementChild || get("close"));
  }

  function openDrawer(section) {
    if (!current) return;
    cancelDigits();
    resetFocus();
    if (!mode && location.protocol !== "file:" && !historyOpen) {
      history.pushState({ drawer: true }, "");
      historyOpen = true;
    }
    mode = section;
    if (mode === "channels" && partial && !loadingCatalog) loadChannels();
    hide();
    screen.classList.remove("clean");
    get("shade").hidden = drawer.hidden = false;
    get("country-back").hidden = true;
    get("filters").hidden = mode === "schedule";
    list.classList.toggle("schedule", mode === "schedule");
    text("drawer-title", mode === "schedule" ? "Efir dasturi" : "Kanallar");
    get("empty-list").hidden = get("on-air").hidden = true;
    get("channels").setAttribute("aria-expanded", String(mode === "channels"));
    hud.inert = true;
    if (mode === "schedule") renderGuide();
    else {
      search.value = "";
      if (!activeGroup || !activeGroup.channels.includes(current)) {
        activeGroup = null;
        if (filter === "favorites" && !favorites.has(current.id)) filter = "countries";
      }
      renderList(true);
    }
  }

  window.addEventListener("popstate", () => {
    historyOpen = false;
    if (returnToGroups()) {
      history.pushState({ drawer: true }, "");
      historyOpen = true;
    } else if (mode) closeDrawer();
  });

  function closeDrawer() {
    clearAdultGroup();
    if (historyOpen) {
      historyOpen = false;
      history.back();
    }
    mode = "";
    get("shade").hidden = drawer.hidden = true;
    hud.inert = false;
    get("channels").setAttribute("aria-expanded", "false");
    resetFocus();
    reveal();
  }

  function drawerKey(key, eventShift) {
    const active = document.activeElement;
    if (key === "Tab") {
      const controls = Array.from(drawer.querySelectorAll("button,input")).filter(el => el.getClientRects().length);
      const idx = controls.indexOf(active);
      if (idx === controls.length - 1 && !eventShift) { focusRow(controls[0]); return true; }
      if (idx <= 0 && eventShift) { focusRow(controls[controls.length - 1]); return true; }
      return false;
    }
    if (active === search && !["ArrowDown", "ArrowUp", "Enter"].includes(key)) return false;
    if ((key === "s" || key === "S") && active.closest(".channel-line")) {
      active.closest(".channel-line").querySelector(".row-star")?.click();
      return true;
    }
    if (key === "ChannelUp" || key === "ChannelDown") {
      zap(key === "ChannelUp" ? 1 : -1);
      return true;
    }
    if (key === "Enter") {
      if (active === search && search.value && list.children.length === 1 &&
          list.firstElementChild.classList.contains("channel-line")) {
        list.firstElementChild.firstElementChild.click();
        return true;
      }
      if (active === search) focusRow(list.firstElementChild || get("empty-action"));
      else if (drawer.contains(active)) active.click();
      return true;
    }
    const items = Array.from(drawer.querySelectorAll("button,input")).filter(node => node.getClientRects().length);
    const index = items.indexOf(active);
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 7, PageUp: -7 }[key];
    if (step) {
      // Pultdagi ↑ va ↓ bitta bosishda keyingi kanalga o‘tadi.
      const rows = items.filter(node => !node.classList.contains("row-star"));
      const pos = rows.indexOf(active.classList.contains("row-star") ? active.previousElementSibling : active);
      focusRow(rows[Math.max(0, Math.min(rows.length - 1, pos + step))]);
      return true;
    }
    if (key === "ArrowRight" || key === "ArrowLeft") {
      if (mode === "schedule") closeDrawer();
      else {
        const pos = tabs.findIndex(tab => tab.dataset.filter === filter);
        const tab = tabs[(pos + (key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
        tab.click();
        if (list.firstElementChild) focusRow(list.firstElementChild);
      }
      return true;
    }
    return false;
  }

  function navigateActions(step) {
    reveal();
    const controls = Array.from(hud.querySelectorAll("#toolbar button, #source, #buffer")).filter(node => node.getClientRects().length);
    const index = controls.indexOf(selectedAction || get("play"));
    resetFocus();
    selectedAction = controls[(index + step + controls.length) % controls.length];
    selectedAction.classList.add("remote-focus");
    selectedAction.focus({ preventScroll: true });
  }

  function back() {
    if (digits) cancelDigits();
    else if (mode) { if (!returnToGroups()) closeDrawer(); }
    else if (!hud.classList.contains("concealed") && state === "playing") hide();
    else openDrawer("channels");
  }

  function handle(key, eventShift) {
    if (mode === "channels" && key === "Escape" && search.value) {
      clearSearch();
      return true;
    }
    if (key === "Escape" || key === "BrowserBack" || (key === "Backspace" && document.activeElement !== search)) {
      back();
      return true;
    }
    if (mode) {
      if (key === "/" && mode === "channels" && document.activeElement !== search) {
        search.focus();
        search.select();
        return true;
      }
      return drawerKey(key, eventShift);
    }
    if (key === "/") {
      openDrawer("channels");
      if (activeGroup !== adultGroup) {
        activeGroup = null;
        filter = "countries";
        renderList();
      }
      search.focus();
      return true;
    }
    if (/^[0-9]$/.test(key)) { numberKey(key); return true; }
    if (key === "Enter" && digits) {
      commitDigits();
      return true;
    }
    if (key === "Enter") {
      const focused = document.activeElement;
      if (!selectedAction && focused.tagName === "BUTTON" && hud.contains(focused)) {
        focused.click();
        return true;
      }
      if (selectedAction) selectedAction.click();
      else if (!get("start-now").hidden) player.startNow();
      else if (state === "error") tune(current);
      else if (hud.classList.contains("concealed")) reveal();
      else openDrawer("channels");
      return true;
    }
    switch (key) {
      case "ChannelUp": case "PageUp": case "ArrowUp": zap(1); break;
      case "ChannelDown": case "PageDown": case "ArrowDown": zap(-1); break;
      case "ArrowLeft": case "ArrowRight":
        if (document.activeElement === volume) return false;
        navigateActions(key === "ArrowRight" ? 1 : -1); break;
      case "AudioVolumeUp": case "+": case "=": setVolume(Number(volume.value) + 5); break;
      case "AudioVolumeDown": case "-": setVolume(Number(volume.value) - 5); break;
      case "AudioVolumeMute": case "m": mute(); break;
      case " ": case "MediaPlayPause": playPause(); break;
      case "MediaPlay": if (state === "paused") playPause(); break;
      case "MediaPause": if (state === "playing") playPause(); break;
      case "b": switchSource(); break;
      case "z": toggleBuffer(); break;
      case "q": toggleSaver(); break;
      case "f": fullscreen(); break;
      case "s": toggleFavorite(); break;
      case "l": case "ChannelList": openDrawer("channels"); break;
      case "g": case "Guide": openDrawer("schedule"); break;
      case "i": case "Info": reveal(); break;
      case "r": case "PreviousChannel": if (previous) tune(previous); break;
      default: return false;
    }
    return true;
  }

  // Android pultida brauzerga uzatiladigan tugmalar va Tizen kodlari.
  const tvKeys = { 10009: "Escape", 427: "ChannelUp", 428: "ChannelDown", 457: "Info",
    458: "Guide", 10073: "ChannelList", 10190: "PreviousChannel", 10252: "MediaPlayPause",
    415: "MediaPlay", 19: "MediaPause", 13: "Enter", 37: "ArrowLeft", 38: "ArrowUp",
    39: "ArrowRight", 40: "ArrowDown", 27: "Escape" };
  document.addEventListener("keydown", event => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing || !current) return;
    const key = tvKeys[event.keyCode] || event.key || "";
    if (event.repeat && ["Enter", " ", "b", "B", "z", "Z", "q", "Q", "MediaPlayPause"].includes(key)) return event.preventDefault();
    if (handle(key.length === 1 ? key.toLowerCase() : key, event.shiftKey)) event.preventDefault();
  });

  tabs.forEach(tab => tab.onclick = () => {
    clearAdultGroup();
    activeGroup = null;
    groupQuery = "";
    filter = tab.dataset.filter;
    search.value = "";
    renderList();
  });
  search.oninput = () => renderList();
  click("clear-search", clearSearch);
  click("on-air", jumpToCurrent);
  click("channels", () => openDrawer("channels"));
  click("guide", () => openDrawer("schedule"));
  click("up-next", () => openDrawer("schedule"));
  click("country-back", returnToGroups);
  click("close", closeDrawer);
  click("shade", closeDrawer);
  click("favorite", toggleFavorite);
  click("previous", () => zap(-1));
  click("next", () => zap(1));
  click("source", switchSource);
  click("retry", () => tune(current));
  click("play", playPause);
  click("mute", mute);
  click("saver", toggleSaver);
  click("buffer", toggleBuffer);
  click("start-now", () => player.startNow());
  applyMode();
  setInterval(() => {
    if (!hud.classList.contains("concealed") && state === "playing") updateReserve();
  }, 1000);
  click("fullscreen", fullscreen);
  screen.addEventListener("click", event => {
    if (event.target !== video && event.target !== screen && event.target !== get("av-player")) return;
    if (hud.classList.contains("concealed") || state !== "playing") reveal();
    else hide();
  });
  screen.addEventListener("mousemove", event => {
    if (mode || (!event.movementX && !event.movementY)) return;
    if (selectedAction) resetFocus();
    reveal();
  });
  document.addEventListener("fullscreenchange", () => {
    setIcon(get("fullscreen"), document.fullscreenElement ? "shrink" : "fullscreen");
    get("fullscreen").setAttribute("aria-label", document.fullscreenElement ? "To‘liq ekrandan chiqish" : "To‘liq ekran");
  });
  document.addEventListener("guidechange", renderGuide);
  video.addEventListener("resize", updateQuality);
  video.addEventListener("volumechange", syncSound);
  volume.oninput = () => setVolume(Number(volume.value));
  video.volume = Math.min(1, Math.max(0, Number(read("volume", .7))));
  syncSound();
  if (native) {
    document.body.classList.add("avplay");
    document.querySelector(".sound").hidden = true;
  }
  if (window.tizen && window.tizen.tvinputdevice) {
    ["ChannelUp", "ChannelDown", "Info", "Guide", "ChannelList", "PreviousChannel",
      "MediaPlayPause", "MediaPlay", "MediaPause", ..."0123456789"].forEach(name => {
      try { window.tizen.tvinputdevice.registerKey(name); }
      catch (error) { /* Pult modelida mavjud tugmalar ishlaydi. */ }
    });
  }
  tick();
  setInterval(tick, 10000);
  setInterval(signalSaver, 30000);
  setInterval(monitor, 60000);

  let lastUpdate = -1;
  let checkTimer;
  let loadingCatalog = false;
  let partial = false;
  function loadChannels(useDefault = false, attempt = 0) {
    if (loadingCatalog) return;
    loadingCatalog = true;
    clearTimeout(checkTimer);
    const file = location.protocol === "file:";
    const quick = !file && !useDefault && !current && attempt < 2 && !partial;
    const path = useDefault ? "data/ochiq.m3u" : "data/kanallar.m3u";
    const request = TVAccess.get(path + (file ? "" : "?view=" + (quick ? "start" : "all") + "&v=20261226-7"));
    // Faqat so‘rov siljishsiz qolganda bekor qilamiz.
    let idle;
    const watch = () => {
      clearTimeout(idle);
      idle = setTimeout(() => request.abort(), 20000);
    };
    request.onprogress = watch;
    watch();
    request.timeout = TVStream.limited(navigator.connection) ? 180000 : 90000;
    request.onloadend = () => {
      loadingCatalog = false;
      clearTimeout(idle);
      if (request.status === 404 && !useDefault) return loadChannels(true);
      const updated = Number(request.getResponseHeader("X-TV-Updated")) || 0;
      const count = Number(request.getResponseHeader("X-TV-Count")) || 0;
      const reconnect = request.status === 401 || request.status === 403;
      if (reconnect && attempt === 0) TVAccess.renew();
      if (!file) {
        checkTimer = setTimeout(() => loadChannels(), updated ? 600000 : 60000);
      }
      if (current && !partial && (updated === lastUpdate || mode)) return;
      const groupKey = activeGroup?.code;
      const ok = request.status === 200 || (file && request.status === 0);
      const parsed = ok ? TVPlaylist.parse(request.responseText || "") : [];
      const preview = quick && count > parsed.length;
      if (!parsed.length || (!preview && count && parsed.length !== count)) {
        if (!file && !useDefault && attempt < 2) {
          clearTimeout(checkTimer);
          checkTimer = setTimeout(() => loadChannels(false, attempt + 1), 700 * (attempt + 1));
        }
        if (!current) {
          if (!file && !useDefault && attempt < 2) return;
          updateState("error");
          text("message", reconnect ? "TV ruxsati yangilanmadi" : "Kanal ro‘yxati ochilmadi");
          get("retry").onclick = () => {
            updateState("loading");
            loadChannels();
          };
        }
        return;
      }
      if (preview) {
        clearTimeout(checkTimer);
        // Dastlabki 32 kanal tayyor. Sust tarmoqda katalog videoni siqib chiqarmasin.
        const previousId = read("last", "");
        const defer = TVStream.limited(navigator.connection) &&
          (!previousId || parsed.some(item => item.id === previousId));
        checkTimer = setTimeout(() => loadChannels(), defer ? 7000 : 150);
      }
      partial = preview;
      if (request.getResponseHeader("X-TV-Relay") === "1") {
        parsed.forEach((channel, index) => { channel.relay = channel.route ?? index; });
      }
      const ordinary = parsed.filter(item => item.category !== "adult");
      if (!ordinary.length) return;
      channels = TVPlaylist.prioritize(ordinary);
      sections.countries = TVPlaylist.byCountry(channels);
      sections.categories = [...TVPlaylist.byCategory(channels), adultGroup];
      lastUpdate = updated;
      TVAccess.report(count || channels.length, updated);
      if (current) {
        const same = current.category === "adult" ? current : channels.find(item => item.id === current.id);
        lastWorking.clear();
        if (previous) previous = channels.find(item => item.id === previous.id);
        if (same) {
          current = same;
          text("number", pad(current.number));
          if (state === "error" && current.category !== "adult") tune(current);
        }
        activeGroup = sections[filter]?.find(group => group.code === groupKey) || null;
        if (activeGroup === adultGroup) {
          adultGroup.channels.forEach((entry, i) => { entry.number = channels.length + i + 1; });
        }
        if (mode === "channels") renderList();
        return;
      }
      get("retry").onclick = null;
      const last = read("last", "");
      const saved = channels.find(item => item.id === last);
      if (preview && last && !saved) return;
      tune(saved || channels[0]);
    };
    request.send();
  }
  TVAccess.start(loadChannels);
}());
