// Sửa dự án Android do "npx cap add android" sinh ra: tên app (Anh, Việt), mã ứng dụng AdMob,
// số phiên bản, ký bản release. Bản iPhone sửa bằng PlistBuddy trong workflow (máy Mac).
// Chạy: node dung_native.mjs android <versionCode> <versionName>
import fs from 'fs';

export const ADMOB_APP_ID = {
  // MÃ THỬ của Google. Có app thật trên AdMob thì thay ở đây và trong ban_app/quang_cao.json
  android: 'ca-app-pub-3940256099942544~3347511713',
  ios: 'ca-app-pub-3940256099942544~1458002511',
};
export const TEN = { en: 'Sky Raid Ace', vi: 'Phi Công Đột Kích' };

const [, , nen, code = '1', name = '1.0.0'] = process.argv;
const sua = (p, f) => { const s = fs.readFileSync(p, 'utf8'); const t = f(s); if (t === s) throw new Error('Không sửa được ' + p); fs.writeFileSync(p, t); };

if (nen === 'android') {
  const res = 'android/app/src/main/res';
  const strings = ten => `<?xml version='1.0' encoding='utf-8'?>
<resources>
    <string name="app_name">${ten}</string>
    <string name="title_activity_main">${ten}</string>
    <string name="package_name">vn.vietnamtieudiem.skyraidace</string>
    <string name="custom_url_scheme">vn.vietnamtieudiem.skyraidace</string>
</resources>
`;
  fs.writeFileSync(`${res}/values/strings.xml`, strings(TEN.en));
  fs.mkdirSync(`${res}/values-vi`, { recursive: true });
  fs.writeFileSync(`${res}/values-vi/strings.xml`, `<?xml version='1.0' encoding='utf-8'?>
<resources>
    <string name="app_name">${TEN.vi}</string>
    <string name="title_activity_main">${TEN.vi}</string>
</resources>
`);
  sua('android/app/src/main/AndroidManifest.xml', s =>
    s.replace(/<application([^>]*)>/, `<application$1>\n        <meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="${ADMOB_APP_ID.android}"/>`));
  sua('android/app/build.gradle', s => {
    s = s.replace(/versionCode \d+/, `versionCode ${code}`).replace(/versionName "[^"]*"/, `versionName "${name}"`);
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
  console.log('Đã sửa dự án Android: tên', TEN, 'phiên bản', code, name, 'ký', process.env.KHOA_JKS ? 'có' : 'không');
} else if (nen === 'admob-ios') {
  process.stdout.write(ADMOB_APP_ID.ios);
} else {
  console.log('Cách dùng: node dung_native.mjs android <versionCode> <versionName> | admob-ios');
}
