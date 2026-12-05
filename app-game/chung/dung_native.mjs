// Sửa dự án Android do "npx cap add android" sinh ra, theo app.json của game:
// tên app (Anh, Việt), mã ứng dụng AdMob, số phiên bản, ký bản release.
// Bản iPhone sửa bằng PlistBuddy trong workflow (máy Mac), lấy giá trị bằng: node ../chung/dung_native.mjs get <khóa>
// Chạy trong thư mục của game: node ../chung/dung_native.mjs android <versionCode> <versionName>
import fs from 'fs';

const app = JSON.parse(fs.readFileSync('app.json', 'utf8'));
const [, , viec, a1 = '1', a2 = '1.0.0'] = process.argv;
const sua = (p, f) => { const s = fs.readFileSync(p, 'utf8'); const t = f(s); if (t === s) throw new Error('Không sửa được ' + p); fs.writeFileSync(p, t); };
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/'/g, "\\'");

if (viec === 'android') {
  const res = 'android/app/src/main/res';
  const strings = (ten, more = '') => `<?xml version='1.0' encoding='utf-8'?>
<resources>
    <string name="app_name">${esc(ten)}</string>
    <string name="title_activity_main">${esc(ten)}</string>${more}
</resources>
`;
  fs.writeFileSync(`${res}/values/strings.xml`, strings(app.ten.en, `
    <string name="package_name">${app.appId}</string>
    <string name="custom_url_scheme">${app.appId}</string>`));
  fs.mkdirSync(`${res}/values-vi`, { recursive: true });
  fs.writeFileSync(`${res}/values-vi/strings.xml`, strings(app.ten.vi));
  sua('android/app/src/main/AndroidManifest.xml', s =>
    s.replace(/<application([^>]*)>/, `<application$1>\n        <meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="${app.admob.android}"/>`));
  sua('android/app/build.gradle', s => {
    s = s.replace(/versionCode \d+/, `versionCode ${a1}`).replace(/versionName "[^"]*"/, `versionName "${a2}"`);
    if (!s.includes('signingConfigs {') && process.env.KHOA_JKS) {
      s = s.replace(/android \{/, `android {
    signingConfigs {
        release {
            storeFile file(System.getenv("KHOA_JKS"))
            storePassword System.getenv("KHOA_MK")
            keyAlias System.getenv("KHOA_TEN") ?: "upload"
            keyPassword System.getenv("KHOA_MK")
        }
    }`);
      s = s.replace(/release \{\n(\s+)minifyEnabled/, 'release {\n$1signingConfig signingConfigs.release\n$1minifyEnabled');
    }
    return s;
  });
  console.log('Đã sửa dự án Android:', app.appId, app.ten, 'phiên bản', a1, a2, 'ký', process.env.KHOA_JKS ? 'có' : 'không');
} else if (viec === 'get') {
  process.stdout.write(String(a1.split('.').reduce((o, k) => o[k], app)));
} else {
  console.log('Cách dùng: node ../chung/dung_native.mjs android <versionCode> <versionName> | get <khóa, vd ten.vi>');
}
