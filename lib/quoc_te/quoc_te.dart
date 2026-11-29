import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'ngon_ngu.dart';

/// Bản quốc tế của app: đóng gói với `--dart-define=QUOC_TE=true`.
/// Bản Việt (mặc định) không đổi gì.
const bool quocTe = bool.fromEnvironment('QUOC_TE');

/// Tên bản quốc tế: người dùng chọn 28/11/2026 ("bàn làm việc của giáo viên"); chưa giữ tên trên kho.
const tenAppQuocTe = 'TeachDesk';

/// Thứ tiếng đang dùng. Đổi giá trị là các màn bản quốc tế vẽ lại.
final ValueNotifier<String> tieng = ValueNotifier<String>('en');

/// Chọn tiếng theo máy: đúng mã thì dùng, không có thì tiếng Anh.
String tiengTheoMay(List<Locale> ds) {
  for (final l in ds) {
    if (bangChu.containsKey(l.languageCode)) return l.languageCode;
  }
  return 'en';
}

/// Đọc tiếng đã chọn lần trước; chưa chọn thì theo tiếng của máy.
Future<void> taiTieng() async {
  final p = await SharedPreferences.getInstance();
  final da = p.getString('qt_tieng');
  GoiQT.laPro = p.getBool('qt_pro') ?? false;
  tieng.value = (da != null && bangChu.containsKey(da))
      ? da
      : tiengTheoMay(WidgetsBinding.instance.platformDispatcher.locales);
}

Future<void> datTieng(String ma) async {
  if (!bangChu.containsKey(ma)) return;
  tieng.value = ma;
  final p = await SharedPreferences.getInstance();
  await p.setString('qt_tieng', ma);
}

/// Lấy chữ theo khóa; thiếu thì lấy tiếng Anh; [n] thay vào chỗ {n}.
String chu(String khoa, {Object? n, Object? m, String? ma}) {
  var s = bangChu[ma ?? tieng.value]?[khoa] ?? bangChu['en']![khoa] ?? khoa;
  if (n != null) s = s.replaceAll('{n}', '$n');
  if (m != null) s = s.replaceAll('{m}', '$m');
  return s;
}

/// Đang chạy bản quốc tế hay không: mặc định theo cờ đóng gói, phép thử đổi được.
bool laQuocTe = quocTe;

/// Chữ dùng chung cho hai bản: bản Việt giữ nguyên câu [vi], bản quốc tế lấy theo [khoa].
String tx(String vi, String khoa, {Object? n, Object? m}) => laQuocTe ? chu(khoa, n: n, m: m) : vi;

/// Gói của bản quốc tế. Người dùng chốt 29/11/2026: làm cho cộng đồng trước, bỏ giới hạn của bản miễn phí
/// (chỉ Trợ lý AI còn giới hạn lượt mỗi ngày, đặt ở máy chủ, vì tốn tiền theo lượt).
/// Muốn bật lại giới hạn (khi có gói trả phí) thì đặt [coGioiHan] = true.
class GoiQT {
  static bool coGioiHan = false;
  static bool laPro = false;
  static const soOChu = 3, soBaiTracNghiem = 3, soTrangPdf = 5;

  static Future<void> tai() async {
    final p = await SharedPreferences.getInstance();
    laPro = p.getBool('qt_pro') ?? false;
  }

  /// Trả về true nếu được làm tiếp. Bản Việt và gói trả phí luôn được.
  /// Chạm giới hạn của bản miễn phí thì hiện hộp nói rõ giới hạn rồi trả về false.
  static Future<bool> duocPhep(BuildContext context, {required bool trongGioiHan, required String cau}) async {
    if (!coGioiHan || !laQuocTe || laPro || trongGioiHan) return true;
    await showDialog<void>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(chu('limTitle')),
        content: Text('$cau\n\n${chu('proSoon')}'),
        actions: [FilledButton(onPressed: () => Navigator.pop(c), child: Text(chu('ok')))],
      ),
    );
    return false;
  }
}

/// Danh sách lớp của bản quốc tế: chỉ lưu trên máy.
class LopQT {
  static Future<List<String>> doc() async {
    final p = await SharedPreferences.getInstance();
    return p.getStringList('qt_lop') ?? <String>[];
  }

  static Future<void> ghi(List<String> ten) async {
    final p = await SharedPreferences.getInstance();
    await p.setStringList('qt_lop', ten);
  }

  /// Tách chữ dán vào thành danh sách tên: mỗi dòng một tên, bỏ dòng trống, bỏ tên trùng.
  static List<String> tach(String s) {
    final kq = <String>[];
    for (final d in const LineSplitter().convert(s)) {
      final t = d.trim();
      if (t.isNotEmpty && !kq.contains(t)) kq.add(t);
    }
    return kq;
  }
}

/// Bảng điểm đội: lưu trên máy.
class DiemDoiQT {
  static Future<List<int>> doc() async {
    final p = await SharedPreferences.getInstance();
    final s = p.getString('qt_diem');
    if (s == null) return [0, 0];
    return (jsonDecode(s) as List<dynamic>).map((e) => e as int).toList();
  }

  static Future<void> ghi(List<int> d) async {
    final p = await SharedPreferences.getInstance();
    await p.setString('qt_diem', jsonEncode(d));
  }
}
