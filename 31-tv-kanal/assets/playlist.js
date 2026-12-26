(function (root) {
  "use strict";

  // Audio tili va telekanal davlati alohida belgilar. ZZ — ma’lumoti yo‘q.
  const countryNames = {
    UZ: "O‘zbekiston", RU: "Rossiya", US: "AQSH", BY: "Belarus", EE: "Estoniya",
    TR: "Turkiya", IN: "Hindiston", FR: "Fransiya", DE: "Germaniya", KG: "Qirg‘iziston", KZ: "Qozog‘iston",
    UA: "Ukraina", CN: "Xitoy", ZZ: "Aniqlanmagan"
  };
  let regions;
  try { regions = new Intl.DisplayNames(["uz"], { type: "region" }); }
  catch (error) { /* Eski TV brauzerlarida ichki nomlar yetarli. */ }

  function countryCode(tags, guide) {
    const tag = /(?:^|\s)tvg-country="\s*([a-z]{2})(?=["\s;,|])/i.exec(tags);
    const suffix = /\.([a-z]{2})(?:@|$)/i.exec(guide || "");
    return (tag ? tag[1] : suffix ? suffix[1] : "ZZ").toUpperCase();
  }

  function countryName(code) {
    return countryNames[code] || (regions && regions.of(code)) || code;
  }

  function byCountry(channels) {
    const groups = new Map();
    const rank = code => code === "UZ" ? 0 : code === "RU" ? 1 : code === "ZZ" ? 3 : 2;
    for (const channel of channels) {
      if (channel.category === "adult") continue;
      const code = channel.country || "ZZ";
      if (!groups.has(code)) {
        const name = countryName(code);
        groups.set(code, { code, name, channels: [] });
      }
      groups.get(code).channels.push(channel);
    }
    return Array.from(groups.values()).sort((a, b) =>
      rank(a.code) - rank(b.code) || a.name.localeCompare(b.name, "uz"));
  }

  // Tartib shu yerda belgilanadi. Faqat ro‘yxatda bor bo‘limlar ko‘rsatiladi.
  const categories = new Map([
    ["cinema", "Kino"], ["music", "Musiqa"], ["sport", "Sport"],
    ["series", "Seriallar"], ["comedy", "Komediya"], ["classic", "Klassika"],
    ["kids", "Bolalar"], ["animation", "Multfilmlar"], ["family", "Oila"],
    ["news", "Yangiliklar"], ["business", "Biznes va iqtisod"], ["weather", "Ob-havo"],
    ["shows", "Ko‘ngilochar"], ["docs", "Hujjatli filmlar"], ["education", "Ta’lim"],
    ["science", "Ilm-fan"], ["travel", "Sayohat"], ["nature", "Tabiat"],
    ["auto", "Avtomobillar"], ["cooking", "Pazandachilik"], ["lifestyle", "Turmush tarzi"],
    ["culture", "Madaniyat"], ["faith", "Diniy"], ["local", "Hududiy"],
    ["politics", "Parlament"], ["public", "Jamoat"], ["shop", "Telebozor"],
    ["relax", "Dam olish"], ["interactive", "Interaktiv"], ["general", "Umumiy"],
    ["other", "Boshqa"], ["adult", "18+"]
  ]);

  function categoryCode(tags, group, name) {
    const tag = /(?:^|\s)tvg-category="([^"]+)"/i.exec(tags);
    const labels = (tag ? tag[1] : "").toLowerCase().split(/[ ,;|]+/);
    const rating = /(?:^|\s)(?:tvg-rating|rating)="(?:18\+?|adult|xxx)"/i.test(tags);
    if (rating || /(?:^|\s)tvg-(?:nsfw|adult)="(?:true|1)"/i.test(tags) ||
        labels.some(label => ["adult", "xxx", "nsfw", "18+"].includes(label)) ||
        /^(?:adult|xxx|18\+|nsfw)$/i.test(group.trim()) ||
        /(?:^|[^a-z0-9])(?:18\+|xxx|nsfw|для взрослых)(?=$|[^a-z0-9])/i.test(group + " " + name)) return "adult";
    const explicit = labels.find(code => categories.has(code));
    if (explicit && explicit !== "other") return explicit;
    // Eski pleylistlarda mavzu ko‘pincha group-title yoki kanal nomida keladi.
    const hint = normalized((tag ? tag[1] + " " : "") + group + " " + name);
    if (/multfilm|animation|cartoon|мультфильм/.test(hint)) return "animation";
    if (/serial|сериал|\bseries\b/.test(hint)) return "series";
    if (/комеди|comedy|комедий/.test(hint)) return "comedy";
    if (/weather|погод|ob-havo/.test(hint)) return "weather";
    if (/business|бизнес|iqtisod|экономик/.test(hint)) return "business";
    if (/кухня|повар|cooking|oshxona|taomlar/.test(hint)) return "cooking";
    if (/travel|путешеств|sayohat/.test(hint)) return "travel";
    if (/science|наука|ilm-fan/.test(hint)) return "science";
    if (/education|ta'lim|обучени/.test(hint)) return "education";
    if (/магазин|shopping|телемагазин/.test(hint)) return "shop";
    if (/природа|nature|табиат/.test(hint)) return "nature";
    if (/спорт|sport|матч!|футбол|football|волейбол|wwe/.test(hint)) return "sport";
    if (/musiqa|music|муз|\bnavo\b/.test(hint)) return "music";
    if (/bolalar|kids|детск|мульт|bolajon|aqlvoy|карусель/.test(hint)) return "kids";
    if (/yangilik|news|новости|информацион|uzreport/.test(hint)) return "news";
    if (/kino|cinema|movies|serial|кино|сериал/.test(hint)) return "cinema";
    if (/hujjatli|documentary|познавател|документал/.test(hint)) return "docs";
    if (/madaniyat|culture|культура/.test(hint)) return "culture";
    if (/ko'ngilochar|entertainment|развлекатель/.test(hint)) return "shows";
    if (/hududiy|regional|региональ/.test(hint)) return "local";
    if (/diniy|религиоз|religio/.test(hint)) return "faith";
    if (/umumiy|general|основные/.test(hint)) return "general";
    return "other";
  }

  function byCategory(channels) {
    const buckets = new Map();
    for (const channel of channels) {
      const code = categories.has(channel.category) ? channel.category : "other";
      if (!buckets.has(code)) buckets.set(code, []);
      buckets.get(code).push(channel);
    }
    return Array.from(categories, ([code, name]) => ({ code, name, channels: buckets.get(code) }))
      .filter(group => group.channels);
  }

  function indices(tags, key) {
    const value = new RegExp('(?:^|\\s)tvg-' + key + '="([0-9,]+)"').exec(tags);
    return value ? value[1].split(",").filter(Boolean).map(Number) : [];
  }

  function parse(text) {
    var channels = [];
    var pending = null;

    text.split(/\r?\n/).forEach(function (line) {
      line = line.trim();
      if (line.indexOf("#EXTINF:") === 0) {
        var divider = line.search(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/);
        if (divider < 0) {
          pending = null;
          return;
        }

        var tags = line.slice(0, divider);
        var guide = /tvg-id="([^"]+)"/i.exec(tags);
        var relay = /tvg-relay="(\d+)"/.exec(tags);
        var local = /tvg-local="(\d+)"/.exec(tags);
        var logo = /tvg-logo="(https:\/\/[^"]+)"/i.exec(tags);
        var group = /group-title="([^"]+)"/i.exec(tags);
        var name = line.slice(divider + 1).replace(/\s*\(\d{3,4}[pi]\)|\s*\[(?:Geo-blocked|Not 24\/7)\]/gi, "").trim();
        pending = name ? {
          name: name,
          backups: [],
          order: indices(tags, "order"),
          device: indices(tags, "device"),
          apiId: guide ? "iptv:" + guide[1] : "",
          fromApi: tags.includes('tvg-api="1"'),
          route: relay ? Number(relay[1]) : null,
          localSources: local ? Number(local[1]) : Infinity,
          country: countryCode(tags, guide && guide[1]),
          category: categoryCode(tags, group ? group[1] : "", name),
          group: group?.[1] === "Jahon" ? "world" : group && /rus/i.test(group[1]) ? "ru" : "uz",
          guide: guide ? guide[1].split("@")[0].toLowerCase() : "",
          logo: logo ? logo[1] : ""
        } : null;
      } else if (pending && line.startsWith("#EXTBACKUP:")) {
        const address = line.slice("#EXTBACKUP:".length).trim();
        if (/^https?:\/\/[^\s]+$/i.test(address) && !pending.backups.includes(address)) {
          pending.backups.push(address);
        }
      } else if (pending && line && line.charAt(0) !== "#") {
        if (/^https?:\/\/[^\s]+$/i.test(line)) {
          pending.url = line;
          pending.backups = pending.backups.filter(url => url !== line);
          pending.id = pending.group + ":" + pending.name.toLowerCase();
          if (pending.fromApi) pending.id = pending.apiId;
          channels.push(pending);
        }
        pending = null;
      }
    });
    return channels;
  }

  function normalized(value) {
    return value.toLowerCase().normalize("NFC").replace(/[ʻ’‘`ʼ]/g, "'").replace(/ё/g, "е");
  }

  function searchKey(input) {
    return normalized(input).replace(/['‘’ʻʼ‛´ʼʹ]/g, "").replace(/\s+/g, " ").trim();
  }

  // Nom va raqam bo‘yicha aniq moslik uzun ro‘yxatda ham tepaga chiqadi.
  function findChannels(items, query) {
    const exact = [], prefixes = [], rest = [];
    const term = searchKey(query);
    if (!term) return items;
    const numeric = /^\d+$/.test(term);
    for (const item of items) {
      const name = item.searchName ?? (item.searchName = searchKey(item.name));
      if (name === term || (numeric && item.number === Number(term))) exact.push(item);
      else if (name.startsWith(term) || (numeric && String(item.number).startsWith(term))) prefixes.push(item);
      else if (name.includes(term)) rest.push(item);
    }
    return exact.concat(prefixes, rest);
  }

  function mark(channel) {
    var name = channel.name.replace(/\s+\(.+$/, "");
    var words = name.split(/\s+/);
    if (name.length <= 5) return name.toUpperCase();
    if (words.length === 1) return name.slice(0, 3).toUpperCase();
    return (words[0].charAt(0) + words[1].slice(0, /^\d/.test(words[1]) ? 2 : 1)).toUpperCase();
  }

  function prioritize(channels) {
    var order = {
      "buxoro mtrk": 2, "o'zbekiston 24": 1, "sevimli tv": 3, "zo'r tv": 4,
      "sport": 5, "yoshlar": 6, "my5": 7, "o'zbekiston": 8, "bolajon": 9,
      "первый": 1, "россия 1": 2, "нтв": 3, "стс": 4, "тнт": 5,
      "мир 24": 6, "карусель": 7, "россия 24": 8
    };

    return channels.map(function (channel, index) {
      return { channel: channel, index: index, priority: order[normalized(channel.name)] || 100 };
    }).sort(function (left, right) {
      if (left.channel.fromApi !== right.channel.fromApi) return left.channel.fromApi ? 1 : -1;
      if (left.channel.group !== right.channel.group) {
        const rank = { uz: 0, ru: 1, world: 2 };
        return rank[left.channel.group] - rank[right.channel.group];
      }
      return left.priority - right.priority || left.index - right.index;
    }).map(function (entry, index) {
      entry.channel.number = index + 1;
      return entry.channel;
    });
  }

  root.TVPlaylist = { parse: parse, mark: mark, normalized: normalized, findChannels, searchKey, prioritize: prioritize, countryName, byCountry, byCategory };
}(typeof module === "object" ? module.exports : window));
