import 'dart:io';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:image_picker/image_picker.dart';

import '../main.dart';
import '../quoc_te/quoc_te.dart';
import '../data/tin_kenh.dart';
import 'tin_kenh.dart' show ManXemClip;
import '../services/an_danh.dart';
import '../services/anh_trang.dart' show anhGuiAi;
import '../services/chon_tep.dart';
import '../services/tro_ly_api.dart';
import 'bieu_tuong.dart';
import 'cau_giup_viec.dart' show ManHuongDan;
import 'chu_ai.dart';
import 'nut_gui.dart';
import 'nut_noi.dart';

class _TinNhan {
  final bool laNguoiDung;
  final String noiDung;
  final String? cauHoi; // câu hỏi đi kèm, để báo cáo
  final String? anh; // đường dẫn ảnh thầy cô chụp kèm câu hỏi
  final bool loi; // câu báo lỗi, không đưa vào ngữ cảnh hỏi tiếp
  final String? cauGoc; // câu thầy cô gõ, để bấm Gửi lại khi lỗi mạng
  final String? traLoiGoc; // câu trả lời còn mã HS01…, dùng làm ngữ cảnh hỏi tiếp và báo cáo
  final List<TinKenh> tinKenh; // toàn bộ clip của kênh (để mở xem trong app)
  final List<int> goiY; // vị trí các clip AI nhắc tới, hiện nút bấm mở ngay
  const _TinNhan(this.laNguoiDung, this.noiDung,
      {this.cauHoi, this.anh, this.loi = false, this.cauGoc, this.traLoiGoc, this.tinKenh = const [], this.goiY = const []});
}

/// Hỏi Trợ lý: hỏi mọi việc, chụp ảnh bài tập để hỏi. Không hiện số câu; máy chủ vẫn có trần chống lạm dụng.
/// Câu có tên học sinh, số điện thoại, email được làm sạch ngay trên máy và gửi sang Claude.
/// Giao diện (chốt 24/11/2026, học cách bố trí ô hỏi của AI Hay): chưa hỏi thì giữa màn chỉ có tên app và một ô hỏi lớn
/// (nút + bên trái, micro bên phải, gõ chữ thì hiện thêm nút gửi); đã hỏi thì ô hỏi nằm sát đáy, tin nhắn ở trên.
/// Hướng dẫn và điểm mạnh của Trợ lý để trong nút ? ở góc trên bên phải.
class HoiTroLy extends StatefulWidget {
  final String? cauHoiDau;
  const HoiTroLy({super.key, this.cauHoiDau});

  @override
  State<HoiTroLy> createState() => _HoiTroLyState();
}

class _HoiTroLyState extends State<HoiTroLy> {
  final _o = TextEditingController();
  final _cuon = ScrollController();
  final _ds = <_TinNhan>[];
  bool _dangCho = false;
  XFile? _anh;
  TepTaiLen? _tep; // tệp PDF hoặc ảnh tải lên
  bool _riengTu = false; // cuộc trò chuyện đã có thông tin cá nhân thì các câu sau cũng đi Claude
  Map<String, String> _ma = {}; // tên học sinh → mã, giữ suốt cuộc trò chuyện

  @override
  void initState() {
    super.initState();
    // Gõ chữ thì nút micro đổi thành nút gửi
    _o.addListener(() {
      if (mounted) setState(() {});
    });
    final c = widget.cauHoiDau;
    if (c != null && c.trim().isNotEmpty) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _gui(c));
    }
  }

  Future<void> _chonAnh() async {
    final nguon = await showModalBottomSheet<Object>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.photo_camera_outlined),
              title: Text(tx('Chụp ảnh', 'takePhoto')),
              onTap: () => Navigator.pop(ctx, ImageSource.camera),
            ),
            ListTile(
              leading: const Icon(Icons.photo_library_outlined),
              title: Text(tx('Chọn ảnh có sẵn', 'pickPhoto')),
              onTap: () => Navigator.pop(ctx, ImageSource.gallery),
            ),
            ListTile(
              leading: const Icon(Icons.upload_file),
              title: Text(tx('Tải tệp lên (PDF, Word, ảnh)', 'uploadFile')),
              onTap: () => Navigator.pop(ctx, 'tep'),
            ),
          ],
        ),
      ),
    );
    if (nguon == null) return;
    if (nguon == 'tep') {
      try {
        final t = await chonTep(['pdf', ...duoiChu, ...duoiAnh]);
        if (t == null || !mounted) return;
        if (t.chu != null) {
          setState(() => _o.text = [_o.text.trim(), t.chu!].where((x) => x.isNotEmpty).join('\n\n'));
        } else {
          setState(() {
            _tep = t;
            _anh = null;
          });
        }
      } on FormatException catch (e) {
        if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
      } catch (_) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(tx('Chưa mở được tệp, thầy cô thử lại.', 'errTry'))));
        }
      }
      return;
    }
    if (nguon is! ImageSource) return;
    try {
      final x = await ImagePicker().pickImage(source: nguon, maxWidth: 1568, maxHeight: 1568, imageQuality: 80);
      if (x != null && mounted) {
        setState(() {
          _anh = x;
          _tep = null;
        });
      }
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(tx('Chưa lấy được ảnh. Thầy cô cho app quyền dùng máy ảnh, ảnh trong Cài đặt.', 'errAccess'))),
      );
    }
  }

  @override
  void dispose() {
    _o.dispose();
    _cuon.dispose();
    super.dispose();
  }

  /// Clip nào có tít xuất hiện trong câu trả lời thì gợi ý; không thấy tít nào thì gợi ý clip mới nhất.
  List<int> _clipDuocNhac(String traLoi, List<TinKenh> ds) {
    if (ds.isEmpty) return const [];
    String chuan(String x) => x.toLowerCase().replaceAll(RegExp(r'[^\p{L}\p{N} ]', unicode: true), '').replaceAll(RegExp(r'\s+'), ' ').trim();
    final tl = chuan(traLoi);
    final co = [for (var i = 0; i < ds.length; i++) if (chuan(ds[i].tit).length > 8 && tl.contains(chuan(ds[i].tit))) i];
    return (co.isEmpty ? [0] : co).take(3).toList();
  }

  Future<void> _gui([String? cau]) async {
    final c = (cau ?? _o.text).trim();
    final anh = _anh;
    final tep = _tep;
    if ((c.isEmpty && anh == null && tep == null) || _dangCho) return;
    _o.clear();
    setState(() {
      _ds.add(_TinNhan(true, [if (tep != null) '📎 ${tep.ten}', if (c.isNotEmpty) c else if (anh != null) tx('(Ảnh)', 'photoTag')].join('\n'), anh: anh?.path));
      _anh = null;
      _tep = null;
      _dangCho = true;
    });
    _cuonXuong();
    final sach = await lamSachCauHoi(c, maDaCo: _ma);
    _ma = sach.ma;
    _riengTu = _riengTu || sach.riengTu;
    // Các lượt hỏi đáp trước, để thầy cô hỏi tiếp ("giải thích thêm", "cho ví dụ") không phải nhắc lại
    final lichSu = [
      for (final t in _ds)
        if (!t.laNguoiDung && !t.loi && t.cauHoi != null && t.cauHoi!.isNotEmpty) (t.cauHoi!, t.traLoiGoc ?? t.noiDung),
    ];
    final dsAnh = <String>[];
    if (anh != null) {
      try {
        // Ảnh PNG, HEIC chọn từ Thư viện ảnh: đổi sang JPEG trước khi gửi (thầy cô báo 24/11/2026)
        dsAnh.add(await anhGuiAi(anh.path));
      } on FormatException {
        if (!mounted) return;
        setState(() {
          _dangCho = false;
          _ds.add(_TinNhan(false, tx('Ảnh này không mở được. Thầy cô chụp lại hoặc chọn ảnh khác.', 'imgBad'), loi: true));
        });
        _cuonXuong();
        return;
      }
    }
    if (tep?.anh != null) dsAnh.add(tep!.anh!);
    // Hỏi về kênh Việt Nam Tiêu Điểm, clip, tin mới: gửi kèm danh sách clip của kênh để AI trả lời đúng
    var guiDi = sach.noiDung;
    var tinKenh = <TinKenh>[];
    // TouchDone không đi cùng kênh Việt Nam Tiêu Điểm: không gửi kèm danh sách clip
    if (!tienIch &&
        RegExp(r'ti[eê]u\s*đi[eể]m|vntđ|vntd|(clip|cip|video|tin|kênh)\s+(của|trong|trên)\s+app', caseSensitive: false)
            .hasMatch(c)) {
      try {
        final tin = (await NguonTin.tai()).where((t) => !t.laTinBao).toList();
        if (tin.isNotEmpty) {
          tinKenh = tin;
          guiDi = '$guiDi\n\n(Thông tin kèm theo để trả lời, không nhắc lại phần này: "Việt Nam Tiêu Điểm" là kênh clip tin giáo dục ngắn '
              'đi cùng app, xem trong mục Tin tức của app. Trả lời đúng điều được hỏi: hỏi clip nào hay thì chọn hẳn một clip cụ thể, '
              'không né, không trả lời chung chung. Khi gợi ý clip, ghi đúng nguyên văn tít clip trong ngoặc kép; '
              'app sẽ hiện nút bấm mở clip đó ngay dưới câu trả lời, nên không chỉ sang trang web hay kênh khác. '
              'Các clip gần đây, mới nhất trước:\n'
              '${tin.take(15).map((t) => '- ${t.ngay.day}/${t.ngay.month}: "${t.tit}" ${t.tomTat}').join('\n')})';
        }
      } catch (_) {}
    }
    final kq = await TroLyApi.hoi(guiDi,
        anh: dsAnh, pdf: tep?.pdf == null ? const [] : [tep!.pdf!], riengTu: _riengTu, lichSu: lichSu);
    if (!mounted) return;
    setState(() {
      _dangCho = false;
      _ds.add(_TinNhan(
        false,
        kq.traLoi == null ? (kq.loi ?? tx('Có lỗi, thầy cô thử lại.', 'errTry')) : traTen(kq.traLoi!, _ma),
        cauHoi: sach.noiDung,
        loi: kq.traLoi == null,
        cauGoc: c,
        traLoiGoc: kq.traLoi,
        tinKenh: tinKenh,
        goiY: kq.traLoi == null ? const [] : _clipDuocNhac(kq.traLoi!, tinKenh),
      ));
    });
    _cuonXuong();
  }

  void _cuonXuong() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_cuon.hasClients) {
        _cuon.animateTo(_cuon.position.maxScrollExtent, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
      }
    });
  }

  Future<void> _baoCao(_TinNhan t) async {
    final lyDos = [
      tx('Sai thông tin', 'rWrong'),
      tx('Nội dung không phù hợp', 'rUnfit'),
      tx('Xúc phạm, độc hại', 'rHarm'),
      tx('Khác', 'rOther'),
    ];
    final lyDo = await showModalBottomSheet<String>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(title: Text(tx('Báo cáo câu trả lời này', 'reportAnswer'), style: const TextStyle(fontWeight: FontWeight.w800))),
            for (final l in lyDos) ListTile(title: Text(l), onTap: () => Navigator.pop(ctx, l)),
          ],
        ),
      ),
    );
    if (lyDo == null) return;
    final ok = await TroLyApi.baoCao(cauHoi: t.cauHoi ?? '', traLoi: t.traLoiGoc ?? t.noiDung, lyDo: lyDo, loai: 'hoi');
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(ok ? tx('Đã gửi báo cáo. Cảm ơn thầy cô.', 'reportSent') : tx('Chưa gửi được, thầy cô thử lại sau.', 'reportFail'))),
    );
  }

  @override
  Widget build(BuildContext context) {
    final dangTroChuyen = _ds.isNotEmpty || _dangCho;
    return Scaffold(
      appBar: AppBar(
        title: Text(tienIch ? tx('Hỏi AI', 'askAi') : 'Hỏi Trợ lý'),
        actions: [
          // Cuộc hỏi mới: xóa các câu đã hỏi trên màn, câu sau không mang theo ngữ cảnh cũ
          if (_ds.isNotEmpty && !_dangCho)
            IconButton(
              key: const Key('nut_hoi_moi'),
              tooltip: tx('Cuộc hỏi mới', 'newChat'),
              onPressed: _hoiMoi,
              icon: const Icon(Icons.add_comment_outlined, color: MauApp.xanhTroi),
            ),
          // Hướng dẫn viết cho thầy cô: TouchDone không hiện
          if (!tienIch)
          IconButton(
            key: const Key('nut_huong_dan'),
            tooltip: 'Hướng dẫn, điểm mạnh của Trợ lý',
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ManHuongDan('hoi'))),
            icon: const Icon(Icons.help_outline_rounded, color: MauApp.xanhTroi),
          ),
        ],
      ),
      body: SafeArea(
        top: false,
        child: dangTroChuyen
            ? Column(
                children: [
                  Expanded(child: _danhSach()),
                  Padding(padding: const EdgeInsets.fromLTRB(12, 4, 12, 10), child: _oHoi(lon: false)),
                ],
              )
            : _manTrong(),
      ),
    );
  }

  /// Chưa hỏi gì: tên app và ô hỏi lớn ở giữa màn, không có chữ hướng dẫn.
  void _hoiMoi() {
    setState(() {
      _ds.clear();
      _o.clear();
      _anh = null;
      _tep = null;
      _riengTu = false;
      _ma = {};
    });
  }

  Widget _manTrong() {
    return LayoutBuilder(
      builder: (context, c) => SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(16, c.maxHeight * 0.16, 16, 24),
        child: Column(
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const BieuTuongNoi(ma: 'hoi', icon: Icons.chat_rounded, size: 40),
                const SizedBox(width: 12),
                Flexible(
                  child: Text(tienIch ? tenAppHienTai : 'Trợ lý số GV',
                      style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w900, color: MauApp.xanhDam)),
                ),
              ],
            ),
            const SizedBox(height: 22),
            _oHoi(lon: true),
          ],
        ),
      ),
    );
  }

  /// Ô hỏi: ảnh, tệp đính kèm; ô chữ "Hỏi AI…"; nút + bên trái, micro hoặc nút gửi bên phải.
  Widget _oHoi({required bool lon}) {
    final coNoiDung = _o.text.trim().isNotEmpty || _anh != null || _tep != null;
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 6, 8, 8),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: const Color(0xFFB9CCEB), width: 1.2),
        boxShadow: const [BoxShadow(color: Color(0x262C6EE8), blurRadius: 16, offset: Offset(0, 6))],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (_tep != null)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: InputChip(
                avatar: Icon(_tep!.pdf != null ? Icons.picture_as_pdf_outlined : Icons.image_outlined, size: 18),
                label: Text(_tep!.ten, overflow: TextOverflow.ellipsis),
                onDeleted: () => setState(() => _tep = null),
              ),
            ),
          if (_anh != null)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Stack(
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(10),
                    child: Image.file(File(_anh!.path), height: 80, fit: BoxFit.cover),
                  ),
                  Positioned(
                    right: 0,
                    top: 0,
                    child: IconButton.filledTonal(
                      visualDensity: VisualDensity.compact,
                      tooltip: tx('Bỏ ảnh', 'removePhoto'),
                      onPressed: () => setState(() => _anh = null),
                      icon: const Icon(Icons.close, size: 16),
                    ),
                  ),
                ],
              ),
            ),
          TextField(
            controller: _o,
            minLines: lon ? 2 : 1,
            maxLines: 5,
            textInputAction: TextInputAction.send,
            onSubmitted: (_) => _gui(),
            style: const TextStyle(fontSize: 16.5),
            decoration: InputDecoration(
              hintText: tx('Hỏi AI…', 'askHint'),
              hintStyle: const TextStyle(fontSize: 16.5, color: MauApp.chuPhu),
              border: InputBorder.none,
              enabledBorder: InputBorder.none,
              focusedBorder: InputBorder.none,
              filled: false,
            ),
          ),
          Row(
            children: [
              IconButton(
                tooltip: tx('Chụp ảnh, chọn ảnh, tải tệp lên', 'attachHint'),
                onPressed: _dangCho ? null : _chonAnh,
                // Nút + nhạt (thầy cô báo nút tròn đen đặc nặng mắt, 26/11/2026)
                icon: Container(
                  width: 36,
                  height: 36,
                  decoration: const BoxDecoration(color: Color(0xFFE6EDF8), shape: BoxShape.circle),
                  child: const Icon(Icons.add_rounded, color: MauApp.xanhDam, size: 26),
                ),
              ),
              const Spacer(),
              // Micro luôn giữ chỗ (đang nghe mà bị gỡ khỏi màn thì máy ngừng nghe); có chữ thì hiện thêm nút gửi
              NutNoi(dich: _o, co: 44),
              if (coNoiDung || _dangCho) ...[
                const SizedBox(width: 10),
                NutGui(bam: () => _gui(), dangCho: _dangCho, co: 44),
              ],
            ],
          ),
        ],
      ),
    );
  }

  Widget _danhSach() {
    return ListView.builder(
      controller: _cuon,
      padding: const EdgeInsets.all(16),
      itemCount: _ds.length + (_dangCho ? 1 : 0),
      itemBuilder: (_, i) {
        if (i == _ds.length) {
          return const Align(
            alignment: Alignment.centerLeft,
            child: Padding(padding: EdgeInsets.all(8), child: CircularProgressIndicator()),
          );
        }
        final t = _ds[i];
        return Align(
          alignment: t.laNguoiDung ? Alignment.centerRight : Alignment.centerLeft,
          child: Container(
            margin: const EdgeInsets.only(bottom: 10),
            constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.82),
            padding: const EdgeInsets.fromLTRB(14, 10, 14, 6),
            decoration: BoxDecoration(
              color: t.laNguoiDung ? MauApp.xanhTroi : Colors.white,
              borderRadius: BorderRadius.circular(18),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (t.anh != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 6),
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(10),
                      child: Image.file(File(t.anh!), height: 140, fit: BoxFit.cover),
                    ),
                  ),
                if (t.laNguoiDung)
                  SelectableText(t.noiDung, style: const TextStyle(fontSize: 15, height: 1.45, color: Colors.white))
                else
                  ChuAI(t.noiDung, style: const TextStyle(fontSize: 15, height: 1.45, color: MauApp.chu)),
                if (t.loi && (t.cauGoc ?? '').isNotEmpty)
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton.icon(
                      onPressed: _dangCho ? null : () => _gui(t.cauGoc),
                      icon: const Icon(Icons.refresh, size: 16),
                      label: Text(tx('Gửi lại', 'resend')),
                    ),
                  ),
                if (!t.laNguoiDung && !t.loi && t.goiY.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  for (final i in t.goiY)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 6),
                      child: OutlinedButton.icon(
                        onPressed: () =>
                            Navigator.of(context).push(MaterialPageRoute(builder: (_) => ManXemClip(ds: t.tinKenh, batDau: i))),
                        icon: const Icon(Icons.play_circle_outline),
                        label: Text('Xem clip: ${t.tinKenh[i].tit}', maxLines: 2, overflow: TextOverflow.ellipsis),
                      ),
                    ),
                  if (trangKenhFacebook.isNotEmpty && !tienIch)
                    TextButton.icon(
                      onPressed: () => launchUrl(Uri.parse(trangKenhFacebook), mode: LaunchMode.externalApplication),
                      icon: const Icon(Icons.open_in_new, size: 18),
                      label: const Text('Mở trang kênh Việt Nam Tiêu Điểm'),
                    ),
                ],
                if (!t.laNguoiDung && !t.loi) ...[
                  const SizedBox(height: 4),
                  Text(
                    tx('AI có thể nhầm. Thầy cô kiểm tra lại thông tin quan trọng trước khi dùng.', 'aiCheck'),
                    style: const TextStyle(fontSize: 11.5, color: MauApp.chuPhu),
                  ),
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton.icon(
                      onPressed: () => _baoCao(t),
                      icon: const Icon(Icons.flag_outlined, size: 16),
                      label: Text(tx('Báo cáo', 'report')),
                    ),
                  ),
                ],
              ],
            ),
          ),
        );
      },
    );
  }
}
