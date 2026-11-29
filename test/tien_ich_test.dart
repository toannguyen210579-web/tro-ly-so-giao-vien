// Phép thử app phổ thông TouchDone. Chạy: flutter test --dart-define=TIEN_ICH=true test/tien_ich_test.dart
// (không có cờ thì bỏ qua cả tệp, để `flutter test` của app giáo viên vẫn chạy như cũ).
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:tro_ly_so_giao_vien/quoc_te/ngon_ngu.dart';
import 'package:tro_ly_so_giao_vien/quoc_te/quoc_te.dart';
import 'package:tro_ly_so_giao_vien/tien_ich/trang_chu_ti.dart';

final _khoaAnh = GlobalKey();

Widget _app() => RepaintBoundary(
      key: _khoaAnh,
      child: MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: ThemeData(useMaterial3: true, colorSchemeSeed: const Color(0xFF1F6FE5), fontFamily: 'BVP'),
        home: ValueListenableBuilder<String>(
          valueListenable: tieng,
          builder: (_, ma, __) => TrangChuTI(key: ValueKey('ti_$ma')),
        ),
      ),
    );

/// Chụp màn ra build/anh_ti/<ten>.png để xem lại.
Future<void> _chup(WidgetTester t, String ten) async {
  await t.runAsync(() async {
    final b = _khoaAnh.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    final anh = await b.toImage(pixelRatio: 2);
    final d = await anh.toByteData(format: ui.ImageByteFormat.png);
    final f = File('build/anh_ti/$ten.png');
    f.parent.createSync(recursive: true);
    f.writeAsBytesSync(d!.buffer.asUint8List());
  });
}

Future<void> _napPhong() async {
  final l = FontLoader('BVP');
  for (final f in ['BeVietnamPro-Regular.ttf', 'BeVietnamPro-Bold.ttf']) {
    final b = File('assets/fonts/$f').readAsBytesSync();
    l.addFont(Future.value(ByteData.view(b.buffer)));
  }
  await l.load();
  final i = FontLoader('MaterialIcons');
  final thu = Platform.environment['FLUTTER_ROOT'];
  final duong = '$thu/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf';
  if (thu != null && File(duong).existsSync()) {
    i.addFont(Future.value(ByteData.view(File(duong).readAsBytesSync().buffer)));
    await i.load();
  }
}

/// Máy thử không có thư mục tài liệu, bộ đọc, bộ nhận giọng của điện thoại: trả lời rỗng.
void _giaMay(WidgetTester t) {
  final m = t.binding.defaultBinaryMessenger;
  m.setMockMethodCallHandler(const MethodChannel('plugins.flutter.io/path_provider'), (c) async => Directory.systemTemp.path);
  m.setMockMethodCallHandler(const MethodChannel('flutter_tts'), (c) async => c.method == 'isLanguageAvailable' ? true : 1);
  m.setMockMethodCallHandler(const MethodChannel('plugin.csdcorp.com/speech_to_text'), (c) async => c.method == 'initialize' ? false : null);
}

/// Bảy tiện ích trên trang chủ: khóa ô, tên tiếng Việt, tên tiếng Anh.
const _o = [
  ('askAi', 'Hỏi AI', 'Ask AI'),
  ('scan', 'Quét PDF', 'Scan to PDF'),
  ('idPhoto', 'Ảnh thẻ', 'ID photo'),
  ('toWord', 'Ảnh sang Word', 'Photo to Word'),
  ('voice', 'Đọc to, ghi lời nói', 'Read aloud, dictate'),
  ('translate', 'Dịch tài liệu', 'Translate'),
  ('files', 'Tệp của tôi', 'My files'),
];

Future<void> _choVe(WidgetTester t) async {
  for (var i = 0; i < 6; i++) {
    await t.pump(const Duration(milliseconds: 250));
  }
}

void main() {
  if (!tienIch) {
    test('Bỏ qua: chỉ chạy khi đóng gói TouchDone (--dart-define=TIEN_ICH=true)', () {});
    return;
  }
  setUpAll(_napPhong);
  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('Đổi cách xưng cho người dùng phổ thông', () {
    expect(xung('Chưa mở được tệp, thầy cô thử lại.'), 'Chưa mở được tệp, bạn thử lại.');
    expect(xung('Thầy cô cho app quyền dùng máy ảnh.'), 'Bạn cho app quyền dùng máy ảnh.');
    expect(xung('Cảm ơn thầy cô.'), 'Cảm ơn bạn.');
  });

  test('Bảng chữ đủ khóa của TouchDone ở cả 21 thứ tiếng', () {
    for (final e in bangChu.entries) {
      for (final k in ['askAi', 'tiTagline', 'toWord', 'translate', 'myFiles', 'voiceShort', 'ttsRead', 'trGo']) {
        expect((e.value[k] ?? '').trim().isNotEmpty, true, reason: '${e.key}/$k');
      }
    }
  });

  testWidgets('Trang chủ tiếng Việt: tên app, ô Hỏi AI lớn, đủ tiện ích', (t) async {
    await t.binding.setSurfaceSize(const Size(390, 844));
    await datTieng('vi');
    expect(laQuocTe, false);
    await t.pumpWidget(_app());
    await t.pumpAndSettle();
    expect(find.text(tenAppTienIchVi), findsOneWidget);
    expect(find.text('Chạm là xong việc giấy tờ'), findsOneWidget);
    for (final (k, vi, _) in _o) {
      expect(find.byKey(ValueKey('o_$k')), findsOneWidget, reason: k);
      expect(find.text(vi), findsWidgets, reason: vi);
    }
    expect(find.textContaining('hầy cô'), findsNothing);
    await _chup(t, '01_trang_chu_vi');
  });

  testWidgets('Trang chủ tiếng Anh: TouchDone; đổi sang tiếng Tây Ban Nha thì chữ đổi và được nhớ', (t) async {
    await t.binding.setSurfaceSize(const Size(390, 844));
    await datTieng('en');
    expect(laQuocTe, true);
    await t.pumpWidget(_app());
    await t.pumpAndSettle();
    expect(find.text('TouchDone'), findsOneWidget);
    expect(find.text('One tap, done.'), findsOneWidget);
    for (final (k, _, en) in _o) {
      expect(find.text(en), findsWidgets, reason: k);
    }
    await _chup(t, '02_trang_chu_en');
    await t.tap(find.byKey(const ValueKey('nut_tieng')));
    await t.pumpAndSettle();
    await t.scrollUntilVisible(find.byKey(const ValueKey('tieng_es')), 120, scrollable: find.byType(Scrollable).last);
    await t.tap(find.byKey(const ValueKey('tieng_es')));
    await t.pumpAndSettle();
    expect(tieng.value, 'es');
    expect(find.text('Pregunta a la IA'), findsWidgets);
    expect((await SharedPreferences.getInstance()).getString('qt_tieng'), 'es');
    await _chup(t, '03_trang_chu_es');
  });

  for (final ma in ['vi', 'en']) {
    testWidgets('Mở từng tiện ích ($ma): mở được, đúng tiếng, không còn chữ "thầy cô"', (t) async {
      await t.binding.setSurfaceSize(const Size(390, 844));
      _giaMay(t);
      await datTieng(ma);
      var so = 10;
      for (final (k, vi, en) in _o) {
        // gỡ cây cũ để bỏ màn đã mở ở vòng trước (pumpWidget cùng kiểu giữ nguyên ngăn xếp màn hình)
        await t.pumpWidget(const SizedBox());
        await t.pump(const Duration(seconds: 1));
        await t.pumpWidget(_app());
        await t.pumpAndSettle();
        final o = find.byKey(ValueKey('o_$k'));
        await t.ensureVisible(o);
        await t.pumpAndSettle();
        await t.tap(o);
        await _choVe(t);
        expect(find.byType(TrangChuTI, skipOffstage: true), findsNothing, reason: '$ma/$k chưa mở');
        expect(find.textContaining('hầy cô'), findsNothing, reason: '$ma/$k');
        if (ma == 'en') expect(find.text(vi), findsNothing, reason: '$ma/$k còn tên tiếng Việt');
        expect(t.takeException(), isNull, reason: '$ma/$k');
        await _chup(t, '${so++}_${k}_$ma');
        expect(en.isNotEmpty, true);
      }
      // trả lại máy thử: dừng các vòng chờ còn lại của màn cuối
      await t.pumpWidget(const SizedBox());
      await t.pump(const Duration(seconds: 5));
    });
  }

  testWidgets('Không tràn chữ ở trang chủ với cả 21 thứ tiếng (màn 360×740)', (t) async {
    await t.binding.setSurfaceSize(const Size(360, 740));
    for (final ma in bangChu.keys) {
      await datTieng(ma);
      await t.pumpWidget(_app());
      await t.pumpAndSettle();
      expect(t.takeException(), isNull, reason: ma);
    }
  });
}
