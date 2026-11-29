"""Gắn vi.lproj, en.lproj/InfoPlist.strings vào dự án Xcode do flutter create sinh ra (TouchDone, 29/11/2026).
Có tệp InfoPlist.strings trong gói app thì máy tiếng Việt hiện tên "Tiện ích số" và câu xin quyền tiếng Việt,
máy khác hiện "TouchDone". Sửa thẳng project.pbxproj (máy chủ đóng gói không cần cài thêm thư viện); chạy lại không thêm trùng."""
import re
import sys

P = sys.argv[1] if len(sys.argv) > 1 else 'ios/Runner.xcodeproj/project.pbxproj'
s = open(P, encoding='utf-8').read()
if 'InfoPlist.strings' in s:
    print('InfoPlist.strings da co trong du an Xcode')
    sys.exit(0)

# Mã đối tượng 24 chữ số hệ 16, không trùng mã có sẵn
co = set(re.findall(r'\b[0-9A-F]{24}\b', s))
def ma(goi):
    m = ('7D0C' + goi.encode().hex().upper() + '0' * 24)[:24]
    assert m not in co, m
    co.add(m)
    return m
BF, VG, EN, VI = ma('tdbf'), ma('tdvg'), ma('tden'), ma('tdvi')

def chen(sau, them, ten):
    global s
    i = s.find(sau)
    if i < 0:
        sys.exit('Khong thay ' + ten + ' trong ' + P)
    i += len(sau)
    s = s[:i] + them + s[i:]

chen('/* Begin PBXBuildFile section */\n',
     f'\t\t{BF} /* InfoPlist.strings in Resources */ = {{isa = PBXBuildFile; fileRef = {VG} /* InfoPlist.strings */; }};\n', 'PBXBuildFile')
chen('/* Begin PBXFileReference section */\n',
     f'\t\t{EN} /* en */ = {{isa = PBXFileReference; lastKnownFileType = text.plist.strings; name = en; path = en.lproj/InfoPlist.strings; sourceTree = "<group>"; }};\n'
     f'\t\t{VI} /* vi */ = {{isa = PBXFileReference; lastKnownFileType = text.plist.strings; name = vi; path = vi.lproj/InfoPlist.strings; sourceTree = "<group>"; }};\n',
     'PBXFileReference')
chen('/* Begin PBXVariantGroup section */\n',
     f'\t\t{VG} /* InfoPlist.strings */ = {{\n\t\t\tisa = PBXVariantGroup;\n\t\t\tchildren = (\n\t\t\t\t{EN} /* en */,\n\t\t\t\t{VI} /* vi */,\n'
     f'\t\t\t);\n\t\t\tname = InfoPlist.strings;\n\t\t\tsourceTree = "<group>";\n\t\t}};\n', 'PBXVariantGroup')

# Nhóm Runner (nhóm có Info.plist) và bước chép tài nguyên của đích Runner (bước có Main.storyboard)
m = re.search(r'/\* Runner \*/ = \{\n\t\t\tisa = PBXGroup;\n\t\t\tchildren = \(\n(?:(?!\);).)*?/\* Info\.plist \*/,\n', s, re.S)
if not m:
    sys.exit('Khong thay nhom Runner')
s = s[:m.end()] + f'\t\t\t\t{VG} /* InfoPlist.strings */,\n' + s[m.end():]
m = re.search(r'isa = PBXResourcesBuildPhase;\n\t\t\tbuildActionMask = \d+;\n\t\t\tfiles = \(\n(?=(?:(?!\);).)*?Main\.storyboard in Resources)', s, re.S)
if not m:
    sys.exit('Khong thay buoc Resources cua Runner')
s = s[:m.end()] + f'\t\t\t\t{BF} /* InfoPlist.strings in Resources */,\n' + s[m.end():]

m = re.search(r'knownRegions = \(\n((?:\t+[^\n]*\n)*?)\t+\);', s)
if not m:
    sys.exit('Khong thay knownRegions')
if not re.search(r'^\t+vi,$', m.group(1), re.M):
    s = s[:m.start(1)] + m.group(1) + '\t\t\t\tvi,\n' + s[m.end(1):]

open(P, 'w', encoding='utf-8').write(s)
print('Da gan vi.lproj, en.lproj/InfoPlist.strings vao du an Xcode')
