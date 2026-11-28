#!/usr/bin/env bash
# Chạy trong ảnh unityci/editor (thư mục kho gắn ở /w). Đóng gói WebGL Gióng Phá Thành.
# Kích hoạt Unity Personal bằng đăng nhập email + mật khẩu (Unity 6 Personal không có số serial,
# GameCI tự trích serial từ tệp .ulf ra "x" nên báo "serial invalid"). Đăng nhập không được thì thử thêm tệp .ulf.
set -uo pipefail
R=/w/build/nhat_ky
OUT=/w/build/WebGL/GiongPhaThanh
mkdir -p "$R" "$OUT" /root/.local/share/unity3d/Unity /root/.cache/unity3d /root/.config/unity3d

# Giấy phép Hub mới là dạng UnityEntitlementLicense.xml (thẻ <root><License><Entitlements>...<Signature>):
# đặt đúng chỗ của giấy phép theo tài khoản trên Linux.
mkdir -p /root/.config/unity3d/Unity/licenses
printf '%s' "$UNITY_LICENSE" > /root/.config/unity3d/Unity/licenses/UnityEntitlementLicense.xml
chmod 600 /root/.config/unity3d/Unity/licenses/UnityEntitlementLicense.xml

dung() {
  local lan="$1"; shift
  unity-editor -batchmode -nographics -quit -logFile /dev/stdout "$@" \
    -projectPath /w/du-an -buildTarget WebGL \
    -executeMethod ThanhCoBuild.DungWebGL -customBuildPath "$OUT" 2>&1 | tee "$R/unity_$lan.log"
  return "${PIPESTATUS[0]}"
}

ma=1
echo "=== lan 1: tep giay phep + dang nhap ==="
dung 1 -username "$UNITY_EMAIL" -password "$UNITY_PASSWORD"; ma=$?
echo "=== ma thoat Unity: $ma ==="
if ! { [ "$ma" -eq 0 ] && [ -f "$OUT/index.html" ]; } && grep -qiE "No ULF license|No license activation|0 entitlement groups|no valid Unity Editor license" "$R/unity_1.log"; then
  echo "=== lan 2: chi tep giay phep, khong dang nhap ==="
  dung 2; ma=$?
  echo "=== ma thoat Unity: $ma ==="
fi

# trả giấy phép để không giữ chỗ máy dựng (Personal theo tài khoản có thể báo không cần trả)
unity-editor -batchmode -nographics -quit -logFile /dev/stdout -returnlicense \
  -username "$UNITY_EMAIL" -password "$UNITY_PASSWORD" > "$R/tra_giay_phep.log" 2>&1 || true

# gom lỗi gọn để đọc
for f in "$R"/unity_*.log; do echo "##### $(basename "$f")"; grep -nE "error CS|Shader error|Error building|BuildFailedException|Exception:|\[Licensing::(Client|Module)\].*(Error|fail|activated|Successfully)|Build (succeeded|completed|failed)|ThanhCoBuild|Build Finished|Result:" "$f" | head -150; done > "$R/loi_gon.txt" 2>/dev/null || true
cuoi=$(ls -t "$R"/unity_*.log 2>/dev/null | head -1); [ -n "$cuoi" ] && tail -n 400 "$cuoi" > "$R/unity_cuoi.log"
chmod -R a+rwX /w/build /w/du-an/Library 2>/dev/null || true
exit "$ma"
