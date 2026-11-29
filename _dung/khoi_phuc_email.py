"""Gỡ phần Cloudflare tự che email (Email Address Obfuscation) khỏi trang tải về, trả lại liên kết mailto như bản gốc."""
import re, sys
def giai(h):
    b = bytes.fromhex(h); k = b[0]
    return ''.join(chr(c ^ k) for c in b[1:])
for p in sys.argv[1:]:
    s = open(p, encoding='utf-8').read()
    n0 = s.count('email-protection')
    s = re.sub(r'<a href="/cdn-cgi/l/email-protection#([0-9a-f]+)"><span class="__cf_email__" data-cfemail="[0-9a-f]+">\[email&#160;protected\]</span></a>',
               lambda m: f'<a href="mailto:{giai(m.group(1))}">{giai(m.group(1))}</a>', s)
    s = re.sub(r'<span class="__cf_email__" data-cfemail="([0-9a-f]+)">\[email&#160;protected\]</span>', lambda m: giai(m.group(1)), s)
    s = re.sub(r'<script data-cfasync="false" src="/cdn-cgi/scripts/[^"]+/email-decode.min.js"></script>', '', s)
    open(p, 'w', encoding='utf-8').write(s)
    print(p, n0, '->', s.count('email-protection'), re.findall(r'mailto:[^"]+', s)[:3])
