import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import '../data/dich.dart';
import '../main.dart';
import '../quoc_te/ngon_ngu.dart' show tenTieng;
import '../quoc_te/quoc_te.dart';
import '../services/anh_trang.dart' show anhGuiAi, chonTrangTuTep;
import '../services/chia_se.dart';
import '../services/chon_tep.dart';
import '../services/dich_tren_may.dart';
import '../services/tep_pdf.dart';
import '../services/tep_word.dart' show taoDocx, taoDocxBang;
import '../services/tro_ly_api.dart';
import 'cau_giup_viec.dart';

/// Dịch tài liệu (tiện ích riêng, chốt 24/11/2026): dán chữ, tệp Word, PDF (cả PDF quét), ảnh chụp trang sách;
/// AI tự nhận ngôn ngữ gốc; dịch sang Việt, Anh, Trung, Nhật, Hàn, Pháp; kiểu Sát nghĩa hoặc Dễ hiểu; song ngữ từng đoạn.
/// Kết quả ra tệp Word và PDF, hộp "Đã lưu tệp" tại chỗ.
/// AI chính: Claude qua máy chủ (chế độ dich, mỗi lượt một trang, 20 trang mỗi ngày).
/// Phòng hờ: mất mạng thì đoạn ngắn Anh ⇄ Việt dịch trên máy bằng ML Kit, ghi "Dịch bởi Google".
/// Không dịch tiếng dân tộc thiểu số (AI dịch kém, gửi phụ huynh sai thì hại), chưa dịch đường link.
class DichTaiLieu extends StatefulWidget {
  const DichTaiLieu({super.key});

  @override
  State<DichTaiLieu> createState() => _DichTaiLieuState();
}

/// Ngôn ngữ đích của bản TouchDone tiếng nước ngoài: tiếng đang dùng trước, rồi các tiếng hay dịch.
/// Tên viết bằng chính tiếng đó; máy chủ đọc được mọi tên.
List<String> get _dsDichQT {
  final ds = <String>[tenTieng[tieng.value] ?? 'English', 'English', 'Tiếng Việt', '中文', '日本語', '한국어', 'Français', 'Español', 'Deutsch'];
  final kq = <String>[];
  for (final n in ds) {
    if (!kq.contains(n)) kq.add(n);
  }
  return kq;
}

class _DichTaiLieuState extends State<DichTaiLieu> {
  final _chu = TextEditingController();
  final _trang = <String>[]; // ảnh, trang PDF cần dịch (đường dẫn tệp ảnh)
  String _den = laQuocTe ? _dsDichQT.first : 'Tiếng Việt';
  String _kieu = kieuSatNghia;
  bool _songNgu = false;
  bool _dangDich = false;
  String _tienDo = '';

  // Kết quả: từng cặp (nguyên văn, bản dịch); không song ngữ thì nguyên văn để trống
  List<(String, String)> _ket = [];
  bool _ketSongNgu = false;
  bool _dichTrenMay = false;
  String _denKet = '';

  @override
  void initState() {
    super.initState();
    DichTrenMay.taiSanNeuCan();
  }

  @override
  void dispose() {
    _chu.dispose();
    super.dispose();
  }

  void _bao(String s) {
    if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(s)));
  }

  Future<void> _chupAnh() async {
    try {
      while (true) {
        final x = await ImagePicker().pickImage(source: ImageSource.camera, imageQuality: 90);
        if (x == null) break;
        setState(() => _trang.add(x.path));
        if (!mounted) return;
        final tiep = await showDialog<bool>(
          context: context,
          builder: (c) => AlertDialog(
            title: Text(tx('Đã có ${_trang.length} trang', 'pagesCount', n: _trang.length)),
            content: Text(tx('Chụp thêm trang tiếp theo?', 'nextPageQ')),
            actions: [
              TextButton(onPressed: () => Navigator.pop(c, false), child: Text(tx('Xong', 'done'))),
              FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(tx('Chụp thêm trang', 'scanMore'))),
            ],
          ),
        );
        if (tiep != true) break;
      }
    } catch (_) {
      _bao(tx('Chưa mở được máy ảnh. Thầy cô cho app quyền dùng máy ảnh trong Cài đặt.', 'errAccess'));
    }
  }

  Future<void> _chonAnh() async {
    try {
      final ds = await ImagePicker().pickMultiImage(imageQuality: 90);
      if (ds.isNotEmpty && mounted) setState(() => _trang.addAll(ds.map((x) => x.path)));
    } catch (_) {
      _bao(tx('Chưa lấy được ảnh. Thầy cô cho app quyền dùng ảnh trong Cài đặt.', 'errAccess'));
    }
  }

  Future<void> _chonTep() async {
    final loai = await showModalBottomSheet<String>(
      context: context,
      builder: (c) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.description_outlined),
              title: Text(tx('Tệp Word, văn bản (.docx, .doc, .txt)', 'fileText')),
              onTap: () => Navigator.pop(c, 'chu'),
            ),
            ListTile(
              leading: const Icon(Icons.picture_as_pdf_outlined),
              title: Text(tx('Tệp PDF hoặc ảnh (cả PDF quét)', 'filePdf')),
              subtitle: Text(tx('Mỗi trang PDF dịch thành một trang', 'filePdfNote')),
              onTap: () => Navigator.pop(c, 'trang'),
            ),
          ],
        ),
      ),
    );
    if (loai == null) return;
    try {
      if (loai == 'chu') {
        final t = await chonTep(duoiChu);
        if (t?.chu == null || !mounted) return;
        setState(() => _chu.text = [_chu.text.trim(), t!.chu!].where((x) => x.isNotEmpty).join('\n\n'));
      } else {
        final kq = await chonTrangTuTep();
        if (kq == null || !mounted) return;
        if (kq.loiNhan != null) _bao(kq.loiNhan!);
        setState(() => _trang.addAll(kq.trang));
      }
    } on FormatException catch (e) {
      _bao(e.message);
    } catch (_) {
      _bao(tx('Chưa mở được tệp, thầy cô thử lại.', 'errTry'));
    }
  }

  Future<void> _dich() async {
    FocusManager.instance.primaryFocus?.unfocus();
    final chu = _chu.text.trim();
    if (chu.isEmpty && _trang.isEmpty) {
      _bao(tx('Thầy cô dán chữ, chụp ảnh hoặc chọn tệp cần dịch.', 'trNeed'));
      return;
    }
    final dau = dauYeuCauDich(_den, _kieu, _songNgu);
    final khoi = chiaKhoiDich(tachDoanDich(chu));
    final trang = List<String>.from(_trang);
    final tong = khoi.length + trang.length;
    setState(() {
      _dangDich = true;
      _ket = [];
      _ketSongNgu = _songNgu;
      _dichTrenMay = false;
      _denKet = _den;
    });
    final ket = <(String, String)>[];
    String? loi;
    var xong = 0;
    for (final k in khoi) {
      setState(() => _tienDo = tx('Đang dịch trang ${xong + 1}/$tong…', 'trProgress', n: xong + 1, m: tong));
      final kq = await TroLyApi.hoi('$dau\n---\n${k.join('\n\n')}', loai: 'dich');
      if (!mounted) return;
      if (kq.traLoi == null) {
        // Mất mạng ngay từ đầu: đoạn ngắn Anh ⇄ Việt dịch trên máy
        final matMang = kq.matMang || (kq.loi ?? '').startsWith('Không kết nối được');
        if (matMang && xong == 0 && trang.isEmpty && khoi.length == 1 && DichTrenMay.dichDuoc(chu, _den)) {
          setState(() => _tienDo = tx('Mất mạng, đang dịch trên máy…', 'trOffline'));
          final t = await DichTrenMay.dich(chu, _den);
          if (!mounted) return;
          if (t != null) {
            ket.addAll(_songNgu ? ghepSongNgu(k, t) : [('', t)]);
            _dichTrenMay = true;
            xong++;
            break;
          }
          loi = tx('Mất mạng, và máy chưa có gói dịch Anh ⇄ Việt (cần mạng wifi để tải lần đầu).', 'aiErrNet');
        } else {
          loi = kq.loi ?? tx('Chưa dịch được, thầy cô thử lại.', 'errTry');
        }
        break;
      }
      ket.addAll(_songNgu ? ghepSongNgu(k, kq.traLoi!) : [('', boDauMarkdownDich(kq.traLoi!))]);
      xong++;
    }
    if (loi == null) {
      for (final p in trang) {
        setState(() => _tienDo = tx('Đang dịch trang ${xong + 1}/$tong…', 'trProgress', n: xong + 1, m: tong));
        final String anh;
        try {
          anh = await anhGuiAi(p);
        } on FormatException {
          loi = tx('Có trang ảnh không mở được, đã bỏ qua.', 'errSkipped', n: 1);
          continue;
        }
        final kq = await TroLyApi.hoi(dau, loai: 'dich', anh: [anh]);
        if (!mounted) return;
        if (kq.traLoi == null) {
          loi = kq.loi ?? tx('Chưa dịch được, thầy cô thử lại.', 'errTry');
          break;
        }
        ket.add(_songNgu ? tachNguyenVanBanDich(kq.traLoi!) : ('', boDauMarkdownDich(kq.traLoi!)));
        xong++;
      }
    }
    if (!mounted) return;
    setState(() {
      _dangDich = false;
      _tienDo = '';
      _ket = ket;
    });
    if (loi != null) {
      _bao(xong == 0 ? loi : '${tx('Đã dịch được $xong/$tong trang.', 'trPartial', n: xong, m: tong)} $loi');
    }
  }

  String get _chuKetQua => _ket
      .map((e) => _ketSongNgu && e.$1.isNotEmpty ? '${e.$1}\n→ ${e.$2}' : e.$2)
      .join('\n\n');

  Future<void> _luuTep() async {
    if (_ket.isEmpty) return;
    try {
      final thu = (await thuMucApp('xuat')).path;
      final ten = 'Ban_dich_${tenTep(_denKet)}_${dauThoiGian(DateTime.now())}';
      final tieuDe = _ketSongNgu ? tx('BẢN DỊCH SONG NGỮ', 'trTitleBi') : tx('BẢN DỊCH', 'trTitle');
      final ds = <File>[];
      final word = File('$thu/$ten.docx');
      if (_ketSongNgu) {
        await word.writeAsBytes(taoDocxBang(
          tieuDe: tieuDe,
          phuDe: tx('Dịch sang $_denKet', 'trTo', m: _denKet),
          bang: [
            [tx('Nguyên văn', 'trOriginal'), tx('Bản dịch', 'trResult')],
            for (final (g, d) in _ket) [g.replaceAll('\n', ' '), d.replaceAll('\n', ' ')],
          ],
          doRong: const [500, 500],
          dongCuoi: [if (_dichTrenMay) tx(DichTrenMay.ghiNguon, 'trByGoogle')],
        ));
      } else {
        await word.writeAsBytes(taoDocx([
          for (final (_, d) in _ket) ...tachDoanDich(d),
          if (_dichTrenMay) tx(DichTrenMay.ghiNguon, 'trByGoogle'),
        ], tieuDe: tieuDe));
      }
      ds.add(word);
      final cjk = coChuCJK(_chuKetQua);
      // Phông PDF của app chưa có chữ Trung, Nhật, Hàn: chỉ xuất Word cho các bản dịch có chữ này
      if (!cjk) {
        final doc = pw.Document(theme: await PhongPdf.theme());
        doc.addPage(pw.MultiPage(
          pageFormat: PdfPageFormat.a4,
          margin: const pw.EdgeInsets.fromLTRB(70, 50, 50, 50),
          build: (_) => [
            pw.Center(child: pw.Text(tieuDe, style: pw.TextStyle(fontSize: 15, fontWeight: pw.FontWeight.bold))),
            pw.Center(child: pw.Text(tx('Dịch sang $_denKet', 'trTo', m: _denKet), style: pw.TextStyle(fontSize: 11, fontStyle: pw.FontStyle.italic))),
            pw.SizedBox(height: 14),
            for (final (g, d) in _ket) ...[
              if (_ketSongNgu && g.isNotEmpty)
                pw.Paragraph(
                  text: g,
                  style: pw.TextStyle(fontSize: 11.5, fontStyle: pw.FontStyle.italic, color: PdfColors.grey700, lineSpacing: 2),
                ),
              for (final dd in tachDoanDich(d))
                pw.Paragraph(text: dd, style: pw.TextStyle(fontSize: 12.5, lineSpacing: 3), textAlign: pw.TextAlign.justify),
              if (_ketSongNgu) pw.Divider(color: PdfColors.grey400, thickness: 0.5),
            ],
            if (_dichTrenMay) pw.Paragraph(text: tx(DichTrenMay.ghiNguon, 'trByGoogle'), style: pw.TextStyle(fontSize: 10, fontStyle: pw.FontStyle.italic)),
          ],
        ));
        final pdf = File('$thu/$ten.pdf');
        await pdf.writeAsBytes(await doc.save());
        ds.add(pdf);
      }
      if (!mounted) return;
      await baoDaLuu(context, ds,
          tieuDe: cjk
              ? tx('Đã lưu bản dịch (Word; có chữ Trung, Nhật, Hàn nên chưa xuất PDF)', 'trSavedWord')
              : tx('Đã lưu bản dịch (Word, PDF)', 'trSaved'));
    } catch (_) {
      _bao(tx('Chưa lưu được tệp, thầy cô thử lại.', 'errTry'));
    }
  }

  Future<void> _baoCao() async {
    final lyDos = [
      tx('Dịch sai nghĩa', 'rWrongTr'),
      tx('Bỏ sót nội dung', 'rMissing'),
      tx('Nội dung không phù hợp', 'rUnfit'),
      tx('Khác', 'rOther'),
    ];
    final lyDo = await showModalBottomSheet<String>(
      context: context,
      builder: (c) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(title: Text(tx('Báo cáo bản dịch này', 'reportTr'), style: const TextStyle(fontWeight: FontWeight.w800))),
            for (final l in lyDos) ListTile(title: Text(l), onTap: () => Navigator.pop(c, l)),
          ],
        ),
      ),
    );
    if (lyDo == null) return;
    final ok = await TroLyApi.baoCao(cauHoi: _chu.text.trim(), traLoi: _chuKetQua, lyDo: lyDo, loai: 'dich');
    _bao(ok ? tx('Đã gửi báo cáo. Cảm ơn thầy cô.', 'reportSent') : tx('Chưa gửi được, thầy cô thử lại sau.', 'reportFail'));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(tx('Dịch tài liệu', 'translate'))),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
        children: [
          const CauGiupViec('dich'),
          TextField(
            controller: _chu,
            minLines: 5,
            maxLines: 12,
            decoration: InputDecoration(
              labelText: tx('Chữ cần dịch', 'trInput'),
              hintText: tx('Dán hoặc gõ chữ cần dịch, hoặc chụp ảnh, chọn tệp ở dưới', 'trInputHint'),
              border: const OutlineInputBorder(),
              alignLabelWithHint: true,
            ),
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              OutlinedButton.icon(
                onPressed: _dangDich ? null : _chupAnh,
                icon: const Icon(Icons.photo_camera_outlined, size: 18),
                label: Text(tx('Chụp ảnh', 'takePhoto')),
              ),
              OutlinedButton.icon(
                onPressed: _dangDich ? null : _chonAnh,
                icon: const Icon(Icons.photo_library_outlined, size: 18),
                label: Text(tx('Ảnh có sẵn', 'pickPhotos')),
              ),
              OutlinedButton.icon(
                onPressed: _dangDich ? null : _chonTep,
                icon: const Icon(Icons.upload_file, size: 18),
                label: Text(tx('Tệp PDF, Word', 'pdfWord')),
              ),
            ],
          ),
          if (_trang.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Align(
                alignment: Alignment.centerLeft,
                child: InputChip(
                  avatar: const Icon(Icons.image_outlined, size: 18),
                  label: Text(tx('${_trang.length} trang ảnh, PDF', 'pagesCount', n: _trang.length)),
                  onDeleted: _dangDich ? null : () => setState(_trang.clear),
                ),
              ),
            ),
          const SizedBox(height: 16),
          Text(tx('Dịch sang', 'trToLabel'), style: const TextStyle(fontWeight: FontWeight.w800)),
          const SizedBox(height: 6),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              for (final n in laQuocTe ? _dsDichQT : dsNgonNguDich)
                ChoiceChip(label: Text(n), selected: _den == n, onSelected: _dangDich ? null : (_) => setState(() => _den = n)),
            ],
          ),
          const SizedBox(height: 4),
          Text(tx('Ngôn ngữ gốc app tự nhận.', 'trAuto'), style: const TextStyle(fontSize: 12.5, color: MauApp.chuPhu)),
          const SizedBox(height: 14),
          Text(tx('Kiểu dịch', 'trStyle'), style: const TextStyle(fontWeight: FontWeight.w800)),
          const SizedBox(height: 6),
          SegmentedButton<String>(
            segments: [
              ButtonSegment(value: kieuSatNghia, label: Text(tx('Sát nghĩa', 'trExact')), icon: const Icon(Icons.gavel_outlined)),
              ButtonSegment(value: kieuDeHieu, label: Text(tx('Dễ hiểu', 'trSimple')), icon: const Icon(Icons.child_care_outlined)),
            ],
            selected: {_kieu},
            onSelectionChanged: _dangDich ? null : (s) => setState(() => _kieu = s.first),
          ),
          const SizedBox(height: 4),
          Text(
            _kieu == kieuSatNghia
                ? tx('Bám câu chữ, văn phong trang trọng: văn bản, tài liệu.', 'trExactNote')
                : (tienIch ? tx('Câu ngắn, từ đơn giản, dễ đọc.', 'trSimpleNote') : 'Câu ngắn, từ đơn giản: đưa học sinh đọc.'),
            style: const TextStyle(fontSize: 12.5, color: MauApp.chuPhu),
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: _songNgu,
            onChanged: _dangDich ? null : (v) => setState(() => _songNgu = v),
            title: Text(tx('Song ngữ', 'trBi'), style: const TextStyle(fontWeight: FontWeight.w800)),
            subtitle: Text(tx('Bản gốc và bản dịch đặt cạnh nhau từng đoạn', 'trBiNote')),
          ),
          const SizedBox(height: 8),
          FilledButton.icon(
            onPressed: _dangDich ? null : _dich,
            icon: _dangDich
                ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                : const Icon(Icons.translate_rounded),
            label: Text(_dangDich ? _tienDo : tx('Dịch', 'trGo')),
          ),
          const SizedBox(height: 4),
          Text(
            tx('Mỗi trang chữ (khoảng 2.500 ký tự), mỗi ảnh hoặc trang PDF tính một lượt; mỗi ngày dịch được 20 trang.', 'trQuota'),
            style: const TextStyle(fontSize: 12, color: MauApp.chuPhu),
          ),
          if (_ket.isNotEmpty) ...[
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.fromLTRB(14, 12, 14, 6),
              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(laQuocTe ? '${chu('trResult')} · $_denKet' : 'Bản dịch (${_denKet.toLowerCase()})', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                  const SizedBox(height: 8),
                  for (final (g, d) in _ket) ...[
                    if (_ketSongNgu && g.isNotEmpty)
                      SelectableText(g, style: const TextStyle(fontStyle: FontStyle.italic, color: MauApp.chuPhu, height: 1.4)),
                    SelectableText(d, style: const TextStyle(fontSize: 15, height: 1.45)),
                    const SizedBox(height: 10),
                  ],
                  Text(
                    _dichTrenMay
                        ? tx(DichTrenMay.ghiNguon, 'trByGoogle')
                        : tx('AI có thể nhầm. Thầy cô đọc lại bản dịch trước khi dùng.', 'aiCheck'),
                    style: const TextStyle(fontSize: 11.5, color: MauApp.chuPhu),
                  ),
                  Wrap(
                    alignment: WrapAlignment.end,
                    spacing: 4,
                    children: [
                      TextButton.icon(
                        onPressed: () {
                          Clipboard.setData(ClipboardData(text: _chuKetQua));
                          _bao(tx('Đã chép bản dịch.', 'copied'));
                        },
                        icon: const Icon(Icons.copy, size: 16),
                        label: Text(tx('Chép', 'copy')),
                      ),
                      if (!_dichTrenMay)
                        TextButton.icon(
                          onPressed: _baoCao,
                          icon: const Icon(Icons.flag_outlined, size: 16),
                          label: Text(tx('Báo cáo', 'report')),
                        ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 10),
            FilledButton.icon(
              onPressed: _luuTep,
              icon: const Icon(Icons.save_alt),
              label: Text(tx('Lưu bản dịch (Word, PDF)', 'trSave')),
            ),
          ],
        ],
      ),
    );
  }
}
