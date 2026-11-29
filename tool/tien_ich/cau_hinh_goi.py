"""Cấu hình đóng gói app phổ thông TouchDone (TIEN_ICH=true): tên, mã gói riêng, câu xin quyền, biểu tượng.
Gọi từ tool/chuan_bi.sh sau khi đã có thư mục android, ios. Một app, hai tên: nhãn dưới biểu tượng máy tiếng Việt
là "Tiện ích số", máy khác là "TouchDone" (Android: values-vi/strings.xml; iPhone: vi.lproj/InfoPlist.strings,
gắn vào dự án Xcode bằng tool/tien_ich/them_tieng_ios.py)."""
import os
import re
import subprocess
import sys

TEN = 'TouchDone'          # người dùng chốt 29/11/2026
TEN_VI = 'Tiện ích số'     # nhãn ngắn dưới biểu tượng; tên đầy đủ "Tiện ích số Một chạm" ở trên kho
MA_GOI = 'vn.vietnamtieudiem.touchdone'
QUYEN_EN = {
    'NSCameraUsageDescription': 'The camera is used to scan documents, take ID photos, turn photos of text into Word and photograph pages to translate or ask AI about.',
    'NSPhotoLibraryUsageDescription': 'Photos you choose are used to make PDFs and ID photos, read text, translate pages and ask AI.',
    'NSMicrophoneUsageDescription': 'The microphone is used only when you dictate text or ask AI by voice.',
    'NSSpeechRecognitionUsageDescription': 'Speech recognition turns what you say into text, only when you tap the microphone.',
}
QUYEN_VI = {
    'NSCameraUsageDescription': 'Dùng máy ảnh để quét giấy tờ, chụp ảnh thẻ, chụp văn bản sang Word, chụp trang cần dịch hoặc cần hỏi AI.',
    'NSPhotoLibraryUsageDescription': 'Ảnh bạn chọn dùng để làm PDF, ảnh thẻ, nhận chữ, dịch và hỏi AI.',
    'NSMicrophoneUsageDescription': 'Dùng micro khi bạn nói để ghi thành chữ hoặc hỏi AI bằng giọng nói.',
    'NSSpeechRecognitionUsageDescription': 'Nhận giọng nói để ghi thành chữ, chỉ khi bạn bấm micro.',
}

p = 'ios/Runner/Info.plist'
if os.path.exists(p):
    s = open(p, encoding='utf-8').read()
    for k, v in QUYEN_EN.items():
        s = re.sub(r'(<key>' + k + r'</key>\s*<string>)[^<]*(</string>)', lambda m, v=v: m.group(1) + v + m.group(2), s)
    s = re.sub(r'(<key>CFBundleDisplayName</key>\s*<string>)[^<]*(</string>)', lambda m: m.group(1) + TEN + m.group(2), s)
    s = re.sub(r'(<key>CFBundleName</key>\s*<string>)[^<]*(</string>)', lambda m: m.group(1) + TEN + m.group(2), s)
    if 'CFBundleAllowMixedLocalizations' not in s:
        i = s.rfind('</dict>')
        s = s[:i] + '\t<key>CFBundleAllowMixedLocalizations</key>\n\t<true/>\n' + s[i:]
    open(p, 'w', encoding='utf-8').write(s)
    for ma, ten, quyen in (('vi', TEN_VI, QUYEN_VI), ('en', TEN, QUYEN_EN)):
        os.makedirs(f'ios/Runner/{ma}.lproj', exist_ok=True)
        dong = [f'"CFBundleDisplayName" = "{ten}";'] + [f'"{k}" = "{v}";' for k, v in quyen.items()]
        open(f'ios/Runner/{ma}.lproj/InfoPlist.strings', 'w', encoding='utf-8').write('\n'.join(dong) + '\n')

p = 'ios/Runner.xcodeproj/project.pbxproj'
if os.path.exists(p):
    s = open(p, encoding='utf-8').read()
    s = re.sub(r'PRODUCT_BUNDLE_IDENTIFIER = [A-Za-z0-9.]+?(\.RunnerTests)?;',
               lambda m: 'PRODUCT_BUNDLE_IDENTIFIER = ' + MA_GOI + (m.group(1) or '') + ';', s)
    open(p, 'w', encoding='utf-8').write(s)
    subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'them_tieng_ios.py'), p], check=True)

p = 'android/app/src/main/AndroidManifest.xml'
if os.path.exists(p):
    s = open(p, encoding='utf-8').read()
    s = re.sub(r'android:label="[^"]*"', 'android:label="@string/app_name"', s, count=1)
    # TouchDone không dùng nhắc việc, không đọc kho ảnh, nhạc, video chung của máy (chọn ảnh, tệp qua bộ chọn của hệ thống,
    # tệp lưu trong thư mục riêng của app). Bỏ các quyền do thư viện (open_filex, thông báo) tự thêm, để Google Play
    # không bắt khai báo quyền ảnh, video và để người dùng không thấy app xin quyền thừa.
    if 'xmlns:tools=' not in s:
        s = s.replace('<manifest ', '<manifest xmlns:tools="http://schemas.android.com/tools" ', 1)
    bo = ['READ_MEDIA_IMAGES', 'READ_MEDIA_VIDEO', 'READ_MEDIA_AUDIO', 'READ_MEDIA_VISUAL_USER_SELECTED', 'READ_EXTERNAL_STORAGE',
          'WRITE_EXTERNAL_STORAGE', 'POST_NOTIFICATIONS', 'RECEIVE_BOOT_COMPLETED', 'SCHEDULE_EXACT_ALARM', 'USE_EXACT_ALARM']
    for q in bo:
        s = re.sub(r'\s*<uses-permission android:name="android\.permission\.' + q + r'"\s*/>', '', s)
        if f'android.permission.{q}" tools:node="remove"' not in s:
            s = s.replace('<application', f'<uses-permission android:name="android.permission.{q}" tools:node="remove"/>\n    <application', 1)
    open(p, 'w', encoding='utf-8').write(s)
    for thu, ten in (('values', TEN), ('values-vi', TEN_VI)):
        os.makedirs(f'android/app/src/main/res/{thu}', exist_ok=True)
        open(f'android/app/src/main/res/{thu}/strings.xml', 'w', encoding='utf-8').write(
            f'<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <string name="app_name">{ten}</string>\n</resources>\n')

for p in ('android/app/build.gradle.kts', 'android/app/build.gradle'):
    if os.path.exists(p):
        s = open(p, encoding='utf-8').read()
        s = re.sub(r'(applicationId\s*=?\s*")[A-Za-z0-9_.]+(")', lambda m: m.group(1) + MA_GOI + m.group(2), s, count=1)
        open(p, 'w', encoding='utf-8').write(s)
        tim = re.search(r'applicationId\s*=?\s*"([^"]+)"', s)
        print('Ma goi Android:', tim.group(1) if tim else 'khong thay')

p = 'pubspec.yaml'
s = open(p, encoding='utf-8').read()
s = s.replace('assets/icon/app_icon.png', 'assets/icon/touchdone_icon.png')
s = s.replace('assets/icon/app_icon_foreground.png', 'assets/icon/touchdone_icon_foreground.png')
s = s.replace('adaptive_icon_background: "#FFFFFF"', 'adaptive_icon_background: "#3B5BFD"')
open(p, 'w', encoding='utf-8').write(s)
print('Da dat cau hinh TouchDone:', TEN, '/', TEN_VI, MA_GOI)
