import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Reja "g'ildiragi": hozirgi bo'lim o'rtada katta, qolganlari uzoqda kichik va xira.
/// Surganda pastdagisi kattalashib keladi, tepadagisi kichrayib ketadi.
/// Tanlangan bo'lim vazifalari pastda — ilovaga kirmasdan belgilanadi.
class WheelPage extends StatefulWidget {
  const WheelPage({super.key});

  @override
  State<WheelPage> createState() => _WheelPageState();
}

class _WheelPageState extends State<WheelPage> {
  static const MethodChannel _ch = MethodChannel('uz.wstore.yordamchi/updater');
  static const double _frac = 0.26;

  List<Map<String, dynamic>> _secs = [];
  PageController? _pc;
  int _sel = 0;
  Timer? _timer;
  bool _first = true;

  @override
  void initState() {
    super.initState();
    _load();
    _ch.invokeMethod('widgetRefresh').then((_) => _load());
    _timer = Timer.periodic(const Duration(seconds: 20), (_) => _load());
  }

  @override
  void dispose() {
    _timer?.cancel();
    _pc?.dispose();
    super.dispose();
  }

  int _nowMin() {
    final n = DateTime.now();
    return n.hour * 60 + n.minute;
  }

  int _currentIndex() {
    final now = _nowMin();
    for (var i = 0; i < _secs.length; i++) {
      final st = (_secs[i]['st'] ?? -1) as int,
          en = (_secs[i]['en'] ?? -1) as int;
      if (st >= 0 && now >= st && now < (en >= 0 ? en : st + 60)) return i;
    }
    for (var i = 0; i < _secs.length; i++) {
      if (((_secs[i]['st'] ?? -1) as int) > now) return i;
    }
    return _secs.isEmpty ? 0 : _secs.length - 1;
  }

  Future<void> _load() async {
    try {
      final s = await _ch.invokeMethod<String>('widgetSections');
      final list = (jsonDecode(s ?? '[]') as List).cast<Map<String, dynamic>>();
      if (!mounted) return;
      setState(() {
        _secs = list;
        if (_first && list.isNotEmpty) {
          _first = false;
          _sel = _currentIndex();
          _pc = PageController(viewportFraction: _frac, initialPage: _sel);
        }
        if (_sel >= list.length) _sel = list.isEmpty ? 0 : list.length - 1;
      });
    } catch (_) {}
  }

  Future<void> _toggle(Map<String, dynamic> sec, Map<String, dynamic> t) async {
    HapticFeedback.selectionClick();
    setState(() => t['s'] = t['s'] == 1 ? 0 : 1);
    try {
      await _ch.invokeMethod('widgetToggle', {
        'plan': sec['p'],
        'index': t['i'],
      });
    } catch (_) {}
    Future.delayed(const Duration(milliseconds: 1500), _load);
  }

  /// Vidjetdan kelingan: ortga bosilganda ilova bosh sahifasi emas,
  /// telefonning bosh ekrani (vidjet turgan joy) ko'rinsin.
  Future<void> _close() async {
    try {
      await _ch.invokeMethod('moveToBack');
    } catch (_) {}
    // Sahifani ilova ekrandan ketgandan keyin yopamiz — aks holda ostidagi
    // bosh sahifa bir lahza ko'rinib qoladi.
    await Future.delayed(const Duration(milliseconds: 500));
    if (mounted) Navigator.of(context).pop();
  }

  String _start(Map<String, dynamic> o) =>
      ((o['time'] ?? '') as String).split('-').first.trim();

  String _count(Map<String, dynamic> o) {
    final ts = (o['tasks'] as List?) ?? const [];
    final d = ts.where((e) => e['s'] == 1).length;
    return '$d/${ts.length}';
  }

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final bg = dark ? const Color(0xFF111111) : const Color(0xFFF4F6F9);
    final fg = dark ? Colors.white : const Color(0xFF111111);
    final hint = dark ? const Color(0xFF9AA0A6) : const Color(0xFF6B7280);
    final cur = _secs.isEmpty ? -1 : _currentIndex();
    final sec = (_secs.isNotEmpty && _sel < _secs.length) ? _secs[_sel] : null;
    final tasks =
        (sec?['tasks'] as List?)?.cast<Map<String, dynamic>>() ?? const [];

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _close();
      },
      child: Scaffold(
        backgroundColor: bg,
        body: SafeArea(
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(8, 4, 16, 0),
                child: Row(
                  children: [
                    IconButton(
                      icon: Icon(Icons.arrow_back, color: fg),
                      onPressed: _close,
                    ),
                    Text(
                      'Bugungi reja',
                      style: TextStyle(
                        color: fg,
                        fontSize: 18,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const Spacer(),
                    if (cur >= 0)
                      TextButton(
                        onPressed: () => _pc?.animateToPage(
                          cur,
                          duration: const Duration(milliseconds: 450),
                          curve: Curves.easeOutCubic,
                        ),
                        child: const Text('Hozir'),
                      ),
                  ],
                ),
              ),
              SizedBox(
                height: 330,
                child: _secs.isEmpty || _pc == null
                    ? Center(
                        child: Text(
                          "Bo'limlar yo'q",
                          style: TextStyle(color: hint),
                        ),
                      )
                    : Stack(
                        children: [
                          ScrollConfiguration(
                            behavior: ScrollConfiguration.of(context)
                                .copyWith(scrollbars: false, overscroll: false),
                            child: PageView.builder(
                              scrollDirection: Axis.vertical,
                              controller: _pc,
                              itemCount: _secs.length,
                              onPageChanged: (i) {
                                HapticFeedback.selectionClick();
                                setState(() => _sel = i);
                              },
                              itemBuilder: (ctx, i) {
                                final o = _secs[i];
                                return AnimatedBuilder(
                                  animation: _pc!,
                                  builder: (ctx, _) {
                                    final page =
                                        _pc!.hasClients &&
                                            _pc!.position.haveDimensions
                                        ? (_pc!.page ?? _sel.toDouble())
                                        : _sel.toDouble();
                                    final d = (page - i).abs().clamp(0.0, 2.0);
                                    final scale =
                                        1.0 -
                                        0.5 * (d > 1 ? 1 : d) -
                                        (d > 1 ? 0.1 * (d - 1) : 0);
                                    final opacity = (1.0 - 0.55 * d).clamp(
                                      0.12,
                                      1.0,
                                    );
                                    return Opacity(
                                      opacity: opacity,
                                      child: Transform.scale(
                                        scale: scale,
                                        child: GestureDetector(
                                          onTap: () => _pc!.animateToPage(
                                            i,
                                            duration: const Duration(
                                              milliseconds: 350,
                                            ),
                                            curve: Curves.easeOutCubic,
                                          ),
                                          child: Container(
                                            color: Colors.transparent,
                                            padding: const EdgeInsets.symmetric(
                                              horizontal: 24,
                                            ),
                                            child: Row(
                                              children: [
                                                SizedBox(
                                                  width: 22,
                                                  child: null,
                                                ),
                                                Text(
                                                  _start(o),
                                                  style: TextStyle(
                                                    color: hint,
                                                    fontSize: 18,
                                                  ),
                                                ),
                                                const SizedBox(width: 12),
                                                Expanded(
                                                  child: FittedBox(
                                                    alignment:
                                                        Alignment.centerLeft,
                                                    fit: BoxFit.scaleDown,
                                                    child: Text(
                                                      (o['name'] ?? '')
                                                          as String,
                                                      maxLines: 1,
                                                      style: TextStyle(
                                                        color: fg,
                                                        fontSize: 28,
                                                        fontWeight:
                                                            FontWeight.w500,
                                                      ),
                                                    ),
                                                  ),
                                                ),
                                                Text(
                                                  _count(o),
                                                  style: const TextStyle(
                                                    color: Color(0xFF3B82F6),
                                                    fontSize: 18,
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ),
                                        ),
                                      ),
                                    );
                                  },
                                );
                              },
                            ),
                          ),
                          const Positioned(
                            left: 24,
                            top: 0,
                            bottom: 0,
                            child: Center(
                              child: Icon(
                                Icons.play_arrow,
                                color: Color(0xFF3B82F6),
                                size: 22,
                              ),
                            ),
                          ),
                        ],
                      ),
              ),
              Divider(height: 1, color: hint.withValues(alpha: 0.3)),
              Expanded(
                child: tasks.isEmpty
                    ? Center(
                        child: Text(
                          'Vazifa yo\'q',
                          style: TextStyle(color: hint),
                        ),
                      )
                    : ListView.builder(
                        padding: const EdgeInsets.fromLTRB(12, 8, 12, 24),
                        itemCount: tasks.length,
                        itemBuilder: (ctx, k) {
                          final t = tasks[k];
                          final done = t['s'] == 1;
                          return InkWell(
                            borderRadius: BorderRadius.circular(12),
                            onTap: () => _toggle(sec!, t),
                            child: Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                                vertical: 14,
                              ),
                              child: Row(
                                children: [
                                  Icon(
                                    done
                                        ? Icons.check_circle
                                        : Icons.radio_button_unchecked,
                                    color: done
                                        ? const Color(0xFF22C55E)
                                        : hint,
                                    size: 26,
                                  ),
                                  const SizedBox(width: 14),
                                  Expanded(
                                    child: Text(
                                      (t['t'] ?? '') as String,
                                      style: TextStyle(
                                        color: done ? hint : fg,
                                        fontSize: 17,
                                        decoration: done
                                            ? TextDecoration.lineThrough
                                            : null,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
