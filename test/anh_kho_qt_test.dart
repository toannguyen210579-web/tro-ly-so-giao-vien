// Ảnh giới thiệu TeachDesk cho App Store (thêm 1/12/2026 khi người dùng nhắn "Gửi duyệt").
// Vẽ đúng app thật (TroLyApp: chủ đề, khung màn rộng của iPad) bằng tiếng Anh, ở cỡ iPhone và iPad,
// rồi tool/quoc_te/anh_kho.py ghép chữ giới thiệu. Không so ảnh, chỉ chụp.
// Chạy: flutter test test/anh_kho_qt_test.dart --dart-define=QUOC_TE=true  → build/anh_kho/{iphone,ipad}/<ten>.png
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:tro_ly_so_giao_vien/main.dart';
import 'package:tro_ly_so_giao_vien/quoc_te/ai_qt.dart';
import 'package:tro_ly_so_giao_vien/quoc_te/ngon_ngu.dart';
import 'package:tro_ly_so_giao_vien/quoc_te/quoc_te.dart';

final _khoa = GlobalKey();

const _lop = ['Ana', 'Ben', 'Chloe', 'Diego', 'Emma', 'Finn', 'Grace', 'Hugo', 'Isla', 'Jack', 'Kai', 'Lena'];

// Mẫu kết quả của công cụ AI "Quiz" (giống dạng máy chủ trả về), để ảnh có nội dung thật.
const _quiz = 'Quiz: Photosynthesis (Grade 6)\n\n'
    '1. What gas do plants take in to make food?\n'
    'A. Oxygen   B. Carbon dioxide   C. Nitrogen   D. Helium\n\n'
    '2. Where does photosynthesis mainly happen?\n'
    'A. Roots   B. Stem   C. Leaves   D. Flowers\n\n'
    '3. Which green pigment captures sunlight?\n'
    'A. Chlorophyll   B. Melanin   C. Keratin   D. Hemoglobin\n\n'
    '4. What do plants release into the air?\n'
    'A. Carbon dioxide   B. Oxygen   C. Smoke   D. Methane\n\n'
    'ANSWER KEY: 1B, 2C, 3A, 4B';

Future<void> _napPhong() async {
  // TroLyApp không đặt phông riêng (trên máy thật là phông hệ thống). Máy thử vẽ chữ không ghi phông bằng phông
  // "FlutterTest" (ô vuông): nạp Be Vietnam Pro vào các tên đó để chữ hiện thật.
  for (final ten in ['FlutterTest', 'Roboto', 'BVP']) {
    final l = FontLoader(ten);
    for (final f in ['BeVietnamPro-Regular.ttf', 'BeVietnamPro-Bold.ttf']) {
      final b = File('assets/fonts/$f').readAsBytesSync();
      l.addFont(Future.value(ByteData.view(b.buffer)));
    }
    await l.load();
  }
  final thu = Platform.environment['FLUTTER_ROOT'];
  final duong = '$thu/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf';
  if (thu != null && File(duong).existsSync()) {
    final i = FontLoader('MaterialIcons');
    i.addFont(Future.value(ByteData.view(File(duong).readAsBytesSync().buffer)));
    await i.load();
  }
}

void main() {
  setUpAll(_napPhong);

  for (final (loai, kich, tile) in const [
    ('iphone', Size(402, 874), 3.0),
    ('ipad', Size(1032, 1376), 2.0),
  ]) {
    testWidgets('Ảnh kho TeachDesk $loai', (t) async {
      Future<void> chup(String ten) async {
        await t.runAsync(() async {
          final b = _khoa.currentContext!.findRenderObject()! as RenderRepaintBoundary;
          final anh = await b.toImage(pixelRatio: tile);
          final d = await anh.toByteData(format: ui.ImageByteFormat.png);
          final f = File('build/anh_kho/$loai/$ten.png');
          f.parent.createSync(recursive: true);
          f.writeAsBytesSync(d!.buffer.asUint8List());
        });
      }

      Future<void> mo(String khoa) async {
        await t.ensureVisible(find.byKey(ValueKey(khoa)));
        await t.pumpAndSettle();
        await t.tap(find.byKey(ValueKey(khoa)));
        await t.pumpAndSettle();
      }

      Future<void> lui() async {
        await t.pageBack();
        await t.pumpAndSettle();
      }

      // Đặt đúng cỡ màn (MediaQuery lấy từ view): iPad rộng 1032 thì app tự dùng khung một cột 800 như máy thật
      t.view.physicalSize = kich * tile;
      t.view.devicePixelRatio = tile;
      addTearDown(t.view.reset);
      SharedPreferences.setMockInitialValues({'qt_lop': _lop});
      tieng.value = 'en';
      laQuocTe = true;
      guiAiQT = (du) async => {'ok': true, 'text': _quiz};
      await t.pumpWidget(RepaintBoundary(key: _khoa, child: const TroLyApp()));
      await t.pumpAndSettle();
      expect(find.text(bangChu['en']!['timer']!), findsOneWidget);
      await chup('01_home');

      // Trợ lý AI: soạn bài trắc nghiệm
      await mo('o_aiTools');
      await t.tap(find.byKey(const ValueKey('ai_quiz')));
      await t.pumpAndSettle();
      await t.enterText(find.byKey(const ValueKey('ai_noi_dung')), 'Photosynthesis: how plants make food from sunlight, water and carbon dioxide.');
      await t.enterText(find.byType(TextField).at(1), 'Grade 6');
      FocusManager.instance.primaryFocus?.unfocus();
      await t.tap(find.byKey(const ValueKey('ai_tao')));
      await t.pumpAndSettle();
      expect(find.textContaining('ANSWER KEY'), findsOneWidget);
      await chup('02_ai');
      await lui();
      await lui();

      // Gọi tên ngẫu nhiên
      await mo('o_picker');
      await t.tap(find.byKey(const ValueKey('nut_goi')));
      for (var k = 0; k < 20; k++) {
        await t.pump(const Duration(milliseconds: 100));
      }
      await t.pumpAndSettle();
      await chup('03_picker');
      await lui();

      // Chia nhóm
      await mo('o_groups');
      await t.tap(find.byKey(const ValueKey('nut_chia')));
      await t.pumpAndSettle();
      await chup('04_groups');
      await lui();

      // Điểm danh: một em đi muộn, một em vắng
      await mo('o_attendance');
      await t.tap(find.text('Ben'));
      await t.pump();
      await t.tap(find.text('Emma'));
      await t.pump();
      await t.tap(find.text('Emma'));
      await t.pumpAndSettle();
      await chup('05_attendance');
      await lui();

      // Đồng hồ đếm ngược đang chạy
      await mo('o_timer');
      await t.tap(find.byKey(const ValueKey('nut_chay')));
      await t.pump(const Duration(seconds: 7));
      await chup('06_timer');
      await t.tap(find.byKey(const ValueKey('nut_chay')));
      await t.pump();
      await lui();

      // Ô chữ: chơi ô chữ mẫu, mở từ khóa
      await mo('o_crossword');
      await t.tap(find.text('Play'));
      await t.pumpAndSettle();
      await t.tap(find.text('Reveal keyword'));
      await t.pumpAndSettle();
      await chup('07_crossword');
      await lui();
      await lui();

      // Giơ thẻ
      await mo('o_answerCards');
      expect(find.text('Answer cards'), findsOneWidget);
      await chup('08_cards');
      await lui();
    }, skip: !quocTe); // chỉ chạy khi dựng bản quốc tế (--dart-define=QUOC_TE=true)
  }
}
