(function (root) {
  "use strict";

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
        var logo = /tvg-logo="(https:\/\/[^"]+)"/i.exec(tags);
        var group = /group-title="([^"]+)"/i.exec(tags);
        var name = line.slice(divider + 1).replace(/\s*\(\d{3,4}[pi]\)|\s*\[(?:Geo-blocked|Not 24\/7)\]/gi, "").trim();
        pending = name ? {
          name: name,
          group: group && /rus/i.test(group[1]) ? "ru" : "uz",
          guide: guide ? guide[1].split("@")[0].toLowerCase() : "",
          logo: logo ? logo[1] : ""
        } : null;
      } else if (pending && line && line.charAt(0) !== "#") {
        if (/^https?:\/\/[^\s]+$/i.test(line)) {
          pending.url = line;
          pending.id = pending.group + ":" + pending.name.toLowerCase();
          channels.push(pending);
        }
        pending = null;
      }
    });
    return channels;
  }

  function normalized(value) {
    return value.toLowerCase().replace(/[ʻ’‘`ʼ]/g, "'").replace(/ё/g, "е");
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
      if (left.channel.group !== right.channel.group) return left.channel.group === "uz" ? -1 : 1;
      return left.priority - right.priority || left.index - right.index;
    }).map(function (entry, index) {
      entry.channel.number = index + 1;
      return entry.channel;
    });
  }

  root.TVPlaylist = { parse: parse, mark: mark, normalized: normalized, prioritize: prioritize };
}(typeof module === "object" ? module.exports : window));
