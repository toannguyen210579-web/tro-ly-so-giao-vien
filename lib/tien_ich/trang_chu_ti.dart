import 'package:flutter/material.dart';

import '../main.dart';
import '../quoc_te/ngon_ngu.dart';
import '../quoc_te/quoc_te.dart';
import '../screens/anh_sang_word.dart';
import '../screens/anh_the.dart';
import '../screens/dich_tai_lieu.dart';
import '../screens/doc_to_ghi_loi.dart';
import '../screens/hoi_tro_ly.dart';
import '../screens/quet_pdf.dart';
import '../screens/tep_cua_toi.dart';

/// Trang chủ TouchDone ("Tiện ích số Một chạm" trên máy tiếng Việt), app phổ thông tách từ app giáo viên (29/11/2026).
/// Hỏi AI là thế mạnh nên đặt thành ô lớn đầu trang (người dùng chốt 29/11/2026: "đưa AI vào như là một cái thế mạnh");
/// bên dưới là các việc giấy tờ hằng ngày, mỗi việc một chạm.
class TrangChuTI extends StatelessWidget {
  const TrangChuTI({super.key});

  void _mo(BuildContext context, Widget man) =>
      Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => man));

  void _chonTieng(BuildContext context) {
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (c) => SafeArea(
        child: ListView(
          shrinkWrap: true,
          children: [
            for (final e in tenTieng.entries)
              ListTile(
                key: ValueKey('tieng_${e.key}'),
                title: Text(e.value),
                trailing: e.key == tieng.value ? const Icon(Icons.check) : null,
                onTap: () {
                  datTieng(e.key);
                  Navigator.of(c).pop();
                },
              ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final o = <_O>[
      _O('scan', tx('Quét PDF', 'scan'), Icons.document_scanner_outlined, const Color(0xFF00838F), () => const QuetPdf()),
      _O('idPhoto', tx('Ảnh thẻ', 'idPhoto'), Icons.badge_outlined, const Color(0xFF5E6AD2), () => const AnhThe()),
      _O('toWord', tx('Ảnh sang Word', 'toWord'), Icons.text_snippet_outlined, const Color(0xFF1F6FE5), () => const AnhSangWord()),
      _O('voice', tx('Đọc to, ghi lời nói', 'voiceShort'), Icons.record_voice_over_outlined, const Color(0xFFEF6A23),
          () => const DocToGhiLoi()),
      _O('translate', tx('Dịch tài liệu', 'translate'), Icons.translate_rounded, const Color(0xFF0B8A6A), () => const DichTaiLieu()),
      _O('files', tx('Tệp của tôi', 'myFiles'), Icons.folder_open_rounded, const Color(0xFFD9A400), () => const TepCuaToi()),
    ];
    return Scaffold(
      appBar: AppBar(
        title: Text(tenAppHienTai),
        actions: [
          TextButton.icon(
            key: const ValueKey('nut_tieng'),
            onPressed: () => _chonTieng(context),
            icon: const Icon(Icons.language),
            label: Text(tieng.value.toUpperCase()),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
        children: [
          Text(tx('Chạm là xong việc giấy tờ', 'tiTagline'),
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: MauApp.chuPhu)),
          const SizedBox(height: 12),
          _OHoiAi(bam: () => _mo(context, const HoiTroLy())),
          const SizedBox(height: 16),
          LayoutBuilder(builder: (context, khung) {
            // Điện thoại 2 cột, máy tính bảng 3 cột; ô cao giãn theo cỡ chữ của máy để tên hai dòng không tràn
            final cot = khung.maxWidth >= 560 ? 3 : 2;
            return GridView(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: cot,
                mainAxisSpacing: 12,
                crossAxisSpacing: 12,
                mainAxisExtent: 104 + MediaQuery.textScalerOf(context).scale(48),
              ),
              children: [
                for (final e in o)
                  Card(
                    margin: EdgeInsets.zero,
                    clipBehavior: Clip.antiAlias,
                    child: InkWell(
                      key: ValueKey('o_${e.khoa}'),
                      onTap: () => _mo(context, e.man()),
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            CircleAvatar(
                              radius: 26,
                              backgroundColor: e.mau.withValues(alpha: 0.14),
                              child: Icon(e.icon, color: e.mau, size: 30),
                            ),
                            const SizedBox(height: 10),
                            Text(
                              e.ten,
                              textAlign: TextAlign.center,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15.5, color: MauApp.chu),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
              ],
            );
          }),
          const SizedBox(height: 14),
          Text(
            tx('Miễn phí. Quét, ảnh thẻ, nhận chữ làm ngay trên máy; Hỏi AI và Dịch cần mạng.', 'tiFoot'),
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 12, color: MauApp.chuPhu),
          ),
        ],
      ),
    );
  }
}

/// Ô Hỏi AI lớn, nổi, màu chuyển tím sang xanh như nút Hỏi Trợ lý của app giáo viên.
class _OHoiAi extends StatelessWidget {
  final VoidCallback bam;
  const _OHoiAi({required this.bam});

  @override
  Widget build(BuildContext context) {
    return Material(
      key: const ValueKey('o_askAi'),
      color: Colors.transparent,
      child: InkWell(
        onTap: bam,
        borderRadius: BorderRadius.circular(22),
        child: Ink(
          padding: const EdgeInsets.fromLTRB(18, 18, 18, 16),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(22),
            gradient: const LinearGradient(colors: [Color(0xFF6A3DE8), Color(0xFF1F6FE5)]),
            boxShadow: const [BoxShadow(color: Color(0x556A3DE8), blurRadius: 18, offset: Offset(0, 8))],
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  const Icon(Icons.auto_awesome, color: Colors.white, size: 30),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(tx('Hỏi AI', 'askAi'),
                        style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w900, color: Colors.white)),
                  ),
                  const Icon(Icons.arrow_forward_rounded, color: Colors.white),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                tx('Hỏi gì cũng được, chụp ảnh giấy tờ, bài tập để hỏi. AI tìm trên mạng, trả lời bằng tiếng Việt.', 'askAiSub'),
                style: const TextStyle(fontSize: 14, height: 1.35, color: Color(0xFFEDE7FF), fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(tx('Hỏi AI…', 'askHint'),
                          style: const TextStyle(fontSize: 16, color: MauApp.chuPhu, fontWeight: FontWeight.w600)),
                    ),
                    const Icon(Icons.photo_camera_outlined, color: MauApp.xanhTroi),
                    const SizedBox(width: 12),
                    const Icon(Icons.mic_none_rounded, color: MauApp.xanhTroi),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _O {
  final String khoa;
  final String ten;
  final IconData icon;
  final Color mau;
  final Widget Function() man;
  const _O(this.khoa, this.ten, this.icon, this.mau, this.man);
}
