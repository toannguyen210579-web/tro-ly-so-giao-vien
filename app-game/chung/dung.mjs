// Dựng thư mục www/ cho app game: chép game/ (bản dựng của game) rồi chèn lớp nối app
// (ban_app/ban_app.js, dựng bằng esbuild) để chạy trước mã game. Cách chèn đặt trong app.json:
//   "chen": {"cach": "dau-head"}                → chèn ngay sau <head>
//   "chen": {"cach": "thay", "the": "<script…>"} → thay thẻ SDK của cổng bằng lớp nối
// Chạy trong thư mục của game: node ../chung/dung.mjs   (sau đó npx cap sync)
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createRequire } from 'module';
// esbuild lấy từ node_modules của thư mục game (nơi chạy lệnh)
const esbuild = createRequire(path.resolve('package.json'))('esbuild');

const app = JSON.parse(fs.readFileSync('app.json', 'utf8'));
const r = await esbuild.build({
  entryPoints: ['ban_app/ban_app.js'], bundle: true, minify: true, format: 'iife',
  target: ['es2019', 'safari14'], write: false, legalComments: 'none',
  nodePaths: [path.resolve('node_modules')],
});
const shim = `<script>/* ban app */${r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')}</script>`;
fs.rmSync('www', { recursive: true, force: true });
fs.cpSync('game', 'www', { recursive: true });
let html = fs.readFileSync('www/index.html', 'utf8');
if (app.chen.cach === 'thay') {
  if (!html.includes(app.chen.the)) throw new Error('Không thấy thẻ cần thay trong game/index.html: ' + app.chen.the);
  html = html.replace(app.chen.the, () => shim);
} else {
  const head = html.search(/<head[^>]*>/i);
  if (head < 0) throw new Error('game/index.html không có thẻ <head>');
  const at = html.indexOf('>', head) + 1;
  html = html.slice(0, at) + '\n' + shim + '\n' + html.slice(at);
}
if (/https?:\/\/[^"' ]*(crazygames-sdk|playgama-bridge|y8\.min)\.js/.test(html)) throw new Error('Còn thẻ tải SDK cổng game trong www/index.html');
fs.writeFileSync('www/index.html', html);
const h = crypto.createHash('sha256').update(html).digest('hex').slice(0, 12);
console.log(`${app.ten.en}: www/index.html ${(html.length / 1048576).toFixed(2)} MB, lớp nối ${(shim.length / 1024).toFixed(1)} KB, sha ${h}`);
