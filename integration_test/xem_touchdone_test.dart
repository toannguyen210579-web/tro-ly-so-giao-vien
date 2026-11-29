// Chụp ảnh màn hình TouchDone (Tiện ích số Một chạm) để làm ảnh cho App Store, Google Play (29/11/2026).
// Chạy trên máy giả lập với máy chủ thật: Hỏi AI, Dịch tài liệu là câu trả lời thật của AI.
// --dart-define=TIEN_ICH=true --dart-define=NGON_NGU=vi|en ; ảnh lưu anh_chay_thu/td_*.png.
// Giấy mẫu (thông báo cắt nước của chung cư tên tự đặt) ở anh_mau_td.dart.

import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker_platform_interface/image_picker_platform_interface.dart';
import 'package:integration_test/integration_test.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:tro_ly_so_giao_vien/main.dart' as app;
import 'package:tro_ly_so_giao_vien/quoc_te/quoc_te.dart';
import 'package:tro_ly_so_giao_vien/screens/anh_sang_word.dart';
import 'package:tro_ly_so_giao_vien/screens/dich_tai_lieu.dart';
import 'package:tro_ly_so_giao_vien/screens/doc_to_ghi_loi.dart';
import 'package:tro_ly_so_giao_vien/screens/hoi_tro_ly.dart';
import 'package:tro_ly_so_giao_vien/screens/quet_pdf.dart';
import 'package:tro_ly_so_giao_vien/tien_ich/trang_chu_ti.dart';

import 'anh_mau_td.dart';

const _ngonNgu = String.fromEnvironment('NGON_NGU', defaultValue: 'vi');
const _chiBuoc = String.fromEnvironment('BUOC');
bool get _vi => _ngonNgu == 'vi';

/// Ảnh mẫu thay cho máy ảnh, thư viện ảnh.
class _AnhMau extends ImagePickerPlatform {
  String duong = '';

  @override
  Future<XFile?> getImageFromSource({required ImageSource source, ImagePickerOptions options = const ImagePickerOptions()}) async =>
      XFile(duong);

  @override
  Future<XFile?> getImage({
    required ImageSource source,
    double? maxWidth,
    double? maxHeight,
    int? imageQuality,
    CameraDevice preferredCameraDevice = CameraDevice.rear,
  }) async =>
      XFile(duong);

  @override
  Future<List<XFile>> getMultiImageWithOptions({MultiImagePickerOptions options = const MultiImagePickerOptions()}) async =>
      [XFile(duong)];

  @override
  Future<List<XFile>?> getMultiImage({double? maxWidth, double? maxHeight, int? imageQuality}) async => [XFile(duong)];
}

const _cauChu = {
  'vi': 'Viết giúp tôi tin nhắn xin sếp cho nghỉ làm ngày mai vì con bị sốt, ngắn gọn, lịch sự.',
  'en': 'Write a short, polite message to my manager asking for tomorrow off because my child has a fever.',
};
const _cauAnh = {
  'vi': 'Giấy này nói gì? Tôi cần làm gì, trước ngày nào?',
  'en': 'What does this notice say, and what do I need to do by when?',
};
const _chuDich = {
  // Bản Việt: dịch thư tiếng Anh sang tiếng Việt; bản Anh: dịch thư tiếng Tây Ban Nha sang tiếng Anh
  'vi': 'Dear Ms. Lan,\n\nThank you for your application for the Customer Service Assistant position. We are pleased to invite you '
      'to an interview on Tuesday, December 15, at 9:30 a.m. at our office, 24 Le Loi Street.\n\nPlease bring a copy of your ID card '
      'and your diploma. The interview will take about 45 minutes. If you cannot attend, please reply to this email before Friday.\n\n'
      'Best regards,\nHuman Resources Team',
  'en': 'Estimado vecino:\n\nLe informamos que el próximo sábado 12 de diciembre se realizará la limpieza del tanque de agua del edificio. '
      'El servicio de agua se suspenderá de 8:00 a 17:00.\n\nLe recomendamos guardar agua suficiente para el día y apagar el calentador '
      'antes de las 8:00. Las familias con personas mayores o niños pequeños pueden pedir agua embotellada gratis en la recepción.\n\n'
      'Gracias por su comprensión.\nLa Administración',
};
const _chuDoc = {
  'vi': 'Chào bạn! Đây là tính năng Đọc to của Tiện ích số Một chạm. Bạn dán bất kỳ đoạn chữ nào vào đây, bấm Đọc to là nghe ngay, '
      'chỉnh được tốc độ đọc. Bấm sang thẻ bên cạnh để nói vào micro, app ghi thành chữ cho bạn.',
  'en': 'Hello! This is the Read aloud tool in TouchDone. Paste any text here and tap Read aloud to listen right away, at the speed you like. '
      'Switch to the next tab to speak into the microphone and the app types for you.',
};

void main() {
  final b = IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  final anhMau = _AnhMau();
  WidgetTester? t0;

  Future<void> cho(WidgetTester t, [int ms = 1500]) async {
    for (var i = 0; i < ms ~/ 100; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
  }

  void kq(String s) {
    // ignore: avoid_print
    print('KQ $s');
  }

  void tatThongBao(WidgetTester t) {
    for (final s in t.stateList<ScaffoldMessengerState>(find.byType(ScaffoldMessenger))) {
      s.removeCurrentSnackBar();
    }
  }

  Future<void> chup(WidgetTester t, String ten, {bool giuThongBao = false}) async {
    if (!giuThongBao) tatThongBao(t);
    FocusManager.instance.primaryFocus?.unfocus();
    await cho(t, 900);
    try {
      await b.takeScreenshot('td_${_ngonNgu}_$ten');
      kq('chup $ten: on');
    } catch (e) {
      kq('chup $ten: LOI $e');
    }
  }

  /// Chờ AI trả lời xong: không còn vòng quay chờ (đã có ít nhất [toiThieu] giây).
  Future<bool> choXong(WidgetTester t, {int giay = 120, int toiThieu = 3}) async {
    await cho(t, toiThieu * 1000);
    var yen = 0;
    for (var i = 0; i < giay * 2; i++) {
      final quay = find.byType(CircularProgressIndicator).evaluate().length + find.byType(LinearProgressIndicator).evaluate().length;
      yen = quay == 0 ? yen + 1 : 0;
      if (yen >= 4) return true;
      await cho(t, 500);
    }
    return false;
  }

  Future<void> bam(WidgetTester t, Finder f, {int ms = 1500}) async {
    FocusManager.instance.primaryFocus?.unfocus();
    await cho(t, 500);
    await t.ensureVisible(f.first);
    await cho(t, 300);
    await t.tap(f.first);
    await cho(t, ms);
  }

  /// Cuộn màn đang mở (danh sách đầu tiên) tới khi thấy [f]; màn điện thoại chưa dựng phần dưới nên phải cuộn.
  Future<void> cuonToi(WidgetTester t, Finder f) async {
    FocusManager.instance.primaryFocus?.unfocus();
    await cho(t, 500);
    try {
      final vt = t.state<ScrollableState>(find.byType(Scrollable).first).position;
      for (var i = 0; i < 40 && f.evaluate().isEmpty && vt.pixels < vt.maxScrollExtent; i++) {
        vt.jumpTo((vt.pixels + 250).clamp(0, vt.maxScrollExtent).toDouble());
        await cho(t, 200);
      }
    } catch (e) {
      kq('cuon: LOI ${e.toString().split('\n').first}');
    }
    await cho(t, 400);
  }

  /// Cuộn danh sách đầu tiên của màn về [viTri] (0 = đầu, 1 = cuối).
  Future<void> cuonVe(WidgetTester t, double viTri) async {
    try {
      final vt = t.state<ScrollableState>(find.byType(Scrollable).first).position;
      vt.jumpTo(vt.maxScrollExtent * viTri);
    } catch (_) {}
    await cho(t, 1000);
  }

  Finder nut(String chu) => find.ancestor(of: find.text(chu), matching: find.byWidgetPredicate((w) => w is ButtonStyleButton));

  Future<void> mo(WidgetTester t, Widget man) async {
    Navigator.of(t.element(find.byType(TrangChuTI, skipOffstage: false))).push(MaterialPageRoute<void>(builder: (_) => man));
    await cho(t, 2500);
  }

  Future<void> buoc(String ten, Future<void> Function() viec) async {
    if (_chiBuoc.isNotEmpty && !_chiBuoc.split(',').contains(ten)) return;
    for (var lan = 1; lan <= 2; lan++) {
      try {
        Navigator.of(t0!.element(find.byType(TrangChuTI, skipOffstage: false))).popUntil((r) => r.isFirst);
        await cho(t0!, 800);
      } catch (_) {}
      try {
        await viec();
        kq('$ten: xong${lan > 1 ? " (lan 2)" : ""}');
        return;
      } catch (e, st) {
        kq('$ten: LOI lan $lan ${e.toString().split('\n').first}');
        kq('$ten: tai ${st.toString().split('\n').where((d) => d.contains('xem_touchdone') || d.contains('lib/')).take(4).join(' <- ')}');
        await chup(t0!, '${ten}_loi', giuThongBao: true);
        tatThongBao(t0!);
      }
    }
  }

  testWidgets('Chụp ảnh TouchDone cho kho ứng dụng', (t) async {
    t0 = t;
    FlutterError.onError = (d) => kq('loi_giao_dien: ${d.exceptionAsString().split('\n').first}');
    final tam = await getTemporaryDirectory();
    final giay = File('${tam.path}/giay_mau_$_ngonNgu.jpg');
    await giay.writeAsBytes(base64Decode((_vi ? anhThongBaoVi : anhThongBaoEn).join()));
    ImagePickerPlatform.instance = anhMau;
    anhMau.duong = giay.path;
    await (await SharedPreferences.getInstance()).setString('qt_tieng', _ngonNgu);

    app.main();
    await cho(t, 4000);
    await b.convertFlutterSurfaceToImage();
    kq('tieng: ${tieng.value}, laQuocTe: $laQuocTe');
    await chup(t, '01_trang_chu');

    // ---------- Hỏi AI: nhờ viết tin nhắn
    await buoc('hoi_chu', () async {
      await mo(t, HoiTroLy(cauHoiDau: _cauChu[_ngonNgu]));
      final xong = await choXong(t);
      kq('hoi_chu: ${xong ? "co tra loi" : "CHUA XONG"}');
      await cho(t, 1500);
      await chup(t, '10_hoi_chu');
    });

    // ---------- Hỏi AI: chụp giấy rồi hỏi
    await buoc('hoi_anh', () async {
      await mo(t, const HoiTroLy());
      await bam(t, find.byIcon(Icons.add_rounded), ms: 1200);
      await bam(t, find.text(tx('Chọn ảnh có sẵn', 'pickPhoto')), ms: 2500);
      await t.enterText(find.byType(TextField).first, _cauAnh[_ngonNgu]!);
      await cho(t, 800);
      await chup(t, '11_hoi_anh_truoc');
      await bam(t, find.byIcon(Icons.arrow_upward), ms: 500);
      final xong = await choXong(t, giay: 150);
      kq('hoi_anh: ${xong ? "co tra loi" : "CHUA XONG"}');
      await cho(t, 1500);
      await chup(t, '13_hoi_anh_cuoi');
      // Ảnh cho kho: đầu cuộc trò chuyện (ảnh giấy, câu hỏi, phần đầu câu trả lời)
      await cuonVe(t, 0);
      await chup(t, '12_hoi_anh');
    });

    // ---------- Dịch tài liệu
    await buoc('dich', () async {
      await mo(t, const DichTaiLieu());
      await t.enterText(find.byType(TextField).first, _chuDich[_ngonNgu]!);
      await cho(t, 800);
      await chup(t, '20_dich_truoc');
      await cuonToi(t, nut(tx('Dịch', 'trGo')));
      await bam(t, nut(tx('Dịch', 'trGo')), ms: 500);
      final xong = await choXong(t, giay: 150);
      kq('dich: ${xong ? "xong" : "CHUA XONG"}');
      await cho(t, 1500);
      await chup(t, '21_dich_xong', giuThongBao: true);
      // Cuộn xuống phần bản dịch
      await cuonVe(t, 1);
      await chup(t, '22_dich_ket_qua');
    });

    // ---------- Ảnh sang Word (nhận chữ trên máy)
    await buoc('sang_word', () async {
      await mo(t, const AnhSangWord());
      await bam(t, nut(tx('Chọn ảnh', 'pickPhotos')), ms: 1000);
      await choXong(t, giay: 60);
      await cho(t, 2000);
      await chup(t, '30_sang_word');
    });

    // ---------- Quét PDF từ ảnh có sẵn
    await buoc('quet', () async {
      await mo(t, const QuetPdf());
      await bam(t, nut(tx('Chọn ảnh có sẵn', 'pickPhotos')), ms: 1000);
      await choXong(t, giay: 40);
      await cho(t, 1500);
      await chup(t, '40_quet', giuThongBao: true);
    });

    // ---------- Đọc to
    await buoc('doc_to', () async {
      await mo(t, const DocToGhiLoi());
      await t.enterText(find.byType(TextField).first, _chuDoc[_ngonNgu]!);
      await cho(t, 800);
      await chup(t, '50_doc_to');
    });
  }, timeout: const Timeout(Duration(minutes: 30)));
}
