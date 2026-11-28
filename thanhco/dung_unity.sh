#!/usr/bin/env bash
# Chạy trong ảnh unityci/editor (thư mục kho gắn ở /w). Đóng gói WebGL Gióng Phá Thành.
# Kích hoạt Unity Personal bằng đăng nhập email + mật khẩu (Unity 6 Personal không có số serial,
# GameCI tự trích serial từ tệp .ulf ra "x" nên báo "serial invalid"). Đăng nhập không được thì thử thêm tệp .ulf.
set -uo pipefail
R=/w/build/nhat_ky
OUT=/w/build/WebGL/GiongPhaThanh
mkdir -p "$R" "$OUT" /root/.local/share/unity3d/Unity /root/.cache/unity3d /root/.config/unity3d

# Unity 6 Personal là giấy phép theo tài khoản (named user). Theo tài liệu Unity: kích hoạt bằng dòng lệnh
# với "-serial" KHÔNG kèm giá trị + -username + -password (GameCI truyền "-serial x" nên báo "serial invalid").
# Nếu UNITY_LICENSE là tệp Unity_lic.ulf kiểu cũ (có <DeveloperData>) thì lấy số serial Personal trong đó (cách của GameCI).
SERIAL=""
if printf '%s' "$UNITY_LICENSE" | grep -q '<DeveloperData Value="'; then
  SERIAL=$(printf '%s' "$UNITY_LICENSE" | grep -o '<DeveloperData Value="[^"]*"' | head -1 | sed 's/.*Value="//; s/"$//' | base64 -d 2>/dev/null | tail -c +5 | tr -d '\0\r\n')
  [ -n "$SERIAL" ] && echo "::add-mask::$SERIAL"
  echo "tep .ulf co serial: $([ -n "$SERIAL" ] && echo co || echo khong) (dai ${#SERIAL})"
else
  echo "tep giay phep khong co DeveloperData (dang giay phep theo tai khoan), kich hoat khong serial"
fi
echo "=== kich hoat giay phep Personal ==="
unity-editor -batchmode -nographics -quit -logFile /dev/stdout \
  -serial $SERIAL -username "$UNITY_EMAIL" -password "$UNITY_PASSWORD" -projectPath /w/du-an 2>&1 | tee "$R/kich_hoat.log"
echo "=== ma thoat kich hoat: ${PIPESTATUS[0]} ==="
ls -la /root/.config/unity3d/Unity/licenses /root/.local/share/unity3d/Unity 2>/dev/null | sed 's/^/  /' || true

dung() {
  local lan="$1"; shift
  unity-editor -batchmode -nographics -quit -logFile /dev/stdout "$@" \
    -projectPath /w/du-an -buildTarget WebGL \
    -executeMethod ThanhCoBuild.DungWebGL -customBuildPath "$OUT" 2>&1 | tee "$R/unity_$lan.log"
  return "${PIPESTATUS[0]}"
}

ma=1
echo "=== lan 1: dong goi ==="
dung 1; ma=$?
echo "=== ma thoat Unity: $ma ==="
if ! { [ "$ma" -eq 0 ] && [ -f "$OUT/index.html" ]; } && grep -qiE "No ULF license|No license activation|0 entitlement groups|no valid Unity Editor license|headless' was not found" "$R/unity_1.log"; then
  echo "=== lan 2: dong goi kem dang nhap ==="
  dung 2 -serial $SERIAL -username "$UNITY_EMAIL" -password "$UNITY_PASSWORD"; ma=$?
  echo "=== ma thoat Unity: $ma ==="
fi

# trả giấy phép để không giữ chỗ máy dựng (Personal theo tài khoản có thể báo không cần trả)
unity-editor -batchmode -nographics -quit -logFile /dev/stdout -returnlicense \
  -username "$UNITY_EMAIL" -password "$UNITY_PASSWORD" > "$R/tra_giay_phep.log" 2>&1 || true

# gom lỗi gọn để đọc
for f in "$R"/kich_hoat.log "$R"/unity_*.log; do echo "##### $(basename "$f")"; grep -nE "error CS|Shader error|Error building|BuildFailedException|Exception:|\[Licensing::(Client|Module)\].*(Error|fail|activated|Successfully)|Build (succeeded|completed|failed)|ThanhCoBuild|Build Finished|Result:" "$f" | head -150; done > "$R/loi_gon.txt" 2>/dev/null || true
cuoi=$(ls -t "$R"/unity_*.log 2>/dev/null | head -1); [ -n "$cuoi" ] && tail -n 400 "$cuoi" > "$R/unity_cuoi.log"
chmod -R a+rwX /w/build /w/du-an/Library 2>/dev/null || true
exit "$ma"
