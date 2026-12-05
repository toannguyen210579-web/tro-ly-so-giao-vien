// Dựng www/index.html cho app: game Sky Raid (game/index.html, bản dựng thường, không SDK cổng)
// + lớp nối app (ban_app/ban_app.js, dựng bằng esbuild) chèn vào đầu <head> để chạy trước mã game.
// Chạy: node dung.mjs   (sau đó npx cap sync)
import * as esbuild from 'esbuild';
import fs from 'fs';
import crypto from 'crypto';

const r = await esbuild.build({
  entryPoints: ['ban_app/ban_app.js'], bundle: true, minify: true, format: 'iife',
  target: ['es2019', 'safari14'], write: false, legalComments: 'none',
});
const shim = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
let html = fs.readFileSync('game/index.html', 'utf8');
const head = html.search(/<head[^>]*>/i);
if (head < 0) throw new Error('game/index.html không có thẻ <head>');
const at = html.indexOf('>', head) + 1;
html = html.slice(0, at) + `\n<script>/* ban app */${shim}</script>\n` + html.slice(at);
// App không cần dòng gợi ý chơi trên trình duyệt; giữ nguyên mọi phần khác của game
fs.mkdirSync('www', { recursive: true });
fs.writeFileSync('www/index.html', html);
const h = crypto.createHash('sha256').update(html).digest('hex').slice(0, 12);
console.log(`www/index.html ${(html.length / 1048576).toFixed(2)} MB, lớp nối ${(shim.length / 1024).toFixed(1)} KB, sha ${h}`);
