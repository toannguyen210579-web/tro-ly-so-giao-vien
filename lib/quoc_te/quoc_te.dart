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

/// App phổ thông TouchDone (chốt tên 29/11/2026): đóng gói với `--dart-define=TIEN_ICH=true`.
/// Một app, hai tên: máy tiếng Việt hiện "Tiện ích số Một chạm", máy khác hiện "TouchDone".
/// Tiếng Việt dùng nguyên các màn bản Việt (đổi cách xưng "thầy cô" thành "bạn"); tiếng khác dùng bảng chữ bản quốc tế.
const bool tienIch = bool.fromEnvironment('TIEN_ICH');
const tenAppTienIch = 'TouchDone';
const tenAppTienIchVi = 'Tiện ích số Một chạm';

/// Tên app theo tiếng đang dùng.
String get tenAppHienTai => tienIch ? (tieng.value == 'vi' ? tenAppTienIchVi : tenAppTienIch) : tenAppQuocTe;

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
  if (tienIch) laQuocTe = tieng.value != 'vi';
}

Future<void> datTieng(String ma) async {
  if (!bangChu.containsKey(ma)) return;
  // TouchDone: tiếng Việt chạy các màn bản Việt, tiếng khác chạy chữ bản quốc tế (đặt trước khi vẽ lại)
  if (tienIch) laQuocTe = ma != 'vi';
  tieng.value = ma;
  final p = await SharedPreferences.getInstance();
  await p.setString('qt_tieng', ma);
}

/// Lấy chữ theo khóa; thiếu thì lấy tiếng Anh; [n] thay vào chỗ {n}.
String chu(String khoa, {Object? n, Object? m, String? ma}) {
  final t = ma ?? tieng.value;
  // Số đếm bằng 1: câu số ít của đúng tiếng đó nếu có ("1 page", không phải "1 pages")
  String? mot;
  if (n == 1) mot = bangChuMot[t]?[khoa];
  var s = mot ?? bangChu[t]?[khoa] ?? bangChu['en']![khoa] ?? khoa;
  if (n != null) s = s.replaceAll('{n}', '$n');
  if (m != null) s = s.replaceAll('{m}', '$m');
  return s;
}

/// Đang chạy bản quốc tế hay không: mặc định theo cờ đóng gói, phép thử đổi được.
bool laQuocTe = quocTe;

/// Chữ dùng chung cho hai bản: bản Việt giữ nguyên câu [vi], bản quốc tế lấy theo [khoa].
/// TouchDone tiếng Việt: câu bản Việt, đổi cách xưng cho người dùng phổ thông.
String tx(String vi, String khoa, {Object? n, Object? m}) => laQuocTe ? chu(khoa, n: n, m: m) : xung(vi);

/// TouchDone dành cho mọi người, không chỉ giáo viên: "thầy cô" thành "bạn". Bản giáo viên giữ nguyên.
String xung(String s) => (!tienIch || !s.contains('hầy cô'))
    ? s
    : s
        .replaceAll('Thầy cô', 'Bạn')
        .replaceAll('thầy cô', 'bạn')
        .replaceAll('THẦY CÔ', 'BẠN');

/// Gói của bản quốc tế. Bản miễn phí có giới hạn; gói trả phí (chưa có mua trong app) bỏ giới hạn.
class GoiQT {
  static bool laPro = false;
  static const soOChu = 3, soBaiTracNghiem = 3, soTrangPdf = 5;

  static Future<void> tai() async {
    final p = await SharedPreferences.getInstance();
    laPro = p.getBool('qt_pro') ?? false;
  }

  /// Trả về true nếu được làm tiếp. Bản Việt và gói trả phí luôn được.
  /// Chạm giới hạn của bản miễn phí thì hiện hộp nói rõ giới hạn rồi trả về false.
  static Future<bool> duocPhep(BuildContext context, {required bool trongGioiHan, required String cau}) async {
    // TouchDone miễn phí, chưa có gói trả phí: không giới hạn
    if (!laQuocTe || tienIch || laPro || trongGioiHan) return true;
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
