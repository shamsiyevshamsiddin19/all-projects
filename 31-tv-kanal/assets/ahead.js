/* MTRK qisqa HLS bo‘laklarida so‘rov kechikishini oldingi yuklash bilan qoplaymiz.
   Har bir kanalga faqat bitta navbat va o‘sha pleylistdagi keyingi to‘liq bo‘lak. */
(function (root) {
  "use strict";
  function create(Loader, details, enabled) {
    let pending = null;
    let mismatches = 0;
    function clear() {
      if (pending) pending.loader.destroy();
      pending = null;
    }

    function prepare(context, config, options) {
      if (!enabled() || mismatches >= 2 || context.part || context.rangeEnd ||
          context.frag.type !== "main" || !Number.isInteger(context.frag.sn)) return;
      const playlist = details();
      if (!playlist || !playlist.live) return;
      const frag = playlist.fragments.find(f => f.sn === context.frag.sn + 1);
      if (!frag || !frag.url || frag.gap || frag.encrypted || frag.byteRange.length ||
          frag.level !== context.frag.level || frag.cc !== context.frag.cc ||
          frag.duration > 6 || new URL(frag.url).origin !== new URL(context.url).origin) return;
      const loader = new Loader(config);
      const item = pending = { loader, url: frag.url, sn: frag.sn, level: frag.level };
      const finish = (kind, args) => {
        if (item.deliver) item.deliver(kind, args);
        else if (kind === "onSuccess") item.complete = args;
        else if (pending === item) clear();
      };
      loader.load({ ...context, frag, url: frag.url }, { ...options }, {
        onSuccess: (...args) => finish("onSuccess", args),
        onError: (...args) => finish("onError", args),
        onTimeout: (...args) => finish("onTimeout", args),
        onAbort: (...args) => finish("onAbort", args)
      });
    }

    class AheadLoader extends Loader {
      constructor(config) {
        super(config);
        this.settings = config;
      }
      load(context, options, callbacks) {
        const item = pending;
        if (item && item.url === context.url && item.sn === context.frag.sn &&
            item.level === context.frag.level && !context.rangeEnd && !context.part) {
          pending = null;
          this.active = item.loader;
          this.context = context;
          const stats = this.stats;
          const deliver = (kind, args) => {
            if (!this.active) return;
            Object.assign(stats, item.loader.stats);
            if (kind === "onSuccess") {
              const [response, , , xhr] = args;
              if (callbacks.onProgress) callbacks.onProgress(stats, context, response.data, xhr);
              callbacks.onSuccess(response, stats, context, xhr);
            } else if (kind === "onError") callbacks.onError(args[0], context, args[2], stats);
            else if (callbacks[kind]) callbacks[kind](stats, context, args[2]);
          };
          item.deliver = deliver;
          Object.assign(stats, item.loader.stats);
          if (item.complete) Promise.resolve().then(() => deliver("onSuccess", item.complete));
        } else {
          if (item) { mismatches++; clear(); }
          super.load(context, options, callbacks);
        }
        prepare(context, this.settings, options);
      }
      abort() {
        if (this.active) this.active.abort();
        else super.abort();
      }
      destroy() {
        if (this.active) this.active.destroy();
        this.active = null;
        super.destroy();
      }
    }
    return { Loader: AheadLoader, clear };
  }
  root.TVAhead = { create };
}(typeof module === "object" ? module.exports : window));
