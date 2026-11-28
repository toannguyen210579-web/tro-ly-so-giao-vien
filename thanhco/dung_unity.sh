#!/usr/bin/env bash
# Chạy trong ảnh unityci/editor (thư mục kho gắn ở /w). Đóng gói WebGL Gióng Phá Thành.
# Kích hoạt Unity Personal bằng đăng nhập email + mật khẩu (Unity 6 Personal không có số serial,
# GameCI tự trích serial từ tệp .ulf ra "x" nên báo "serial invalid"). Đăng nhập không được thì thử thêm tệp .ulf.
set -uo pipefail
R=/w/build/nhat_ky
OUT=/w/build/WebGL/GiongPhaThanh
mkdir -p "$R" "$OUT" /root/.local/share/unity3d/Unity /root/.cache/unity3d /root/.config/unity3d

dung() {
  unity-editor -batchmode -nographics -quit -logFile /dev/stdout \
    -username "$UNITY_EMAIL" -password "$UNITY_PASSWORD" \
    -projectPath /w/du-an -buildTarget WebGL \
    -executeMethod ThanhCoBuild.DungWebGL -customBuildPath "$OUT" 2>&1 | tee "$R/unity_$1.log"
  return "${PIPESTATUS[0]}"
}

ma=1
for lan in 1 2; do
  echo "=== lan dong goi $lan ==="
  dung "$lan"; ma=$?
  echo "=== ma thoat Unity: $ma ==="
  [ "$ma" -eq 0 ] && [ -f "$OUT/index.html" ] && break
  if grep -qiE "no valid unity editor license|license is not active|licens(e|ing).*(fail|invalid|error)" "$R/unity_$lan.log"; then
    echo "loi giay phep, thu them tep .ulf"
    printf '%s' "$UNITY_LICENSE" > /root/.local/share/unity3d/Unity/Unity_lic.ulf
  else
    break
  fi
done

# trả giấy phép để không giữ chỗ máy dựng (Personal theo tài khoản có thể báo không cần trả)
unity-editor -batchmode -nographics -quit -logFile /dev/stdout -returnlicense \
  -username "$UNITY_EMAIL" -password "$UNITY_PASSWORD" > "$R/tra_giay_phep.log" 2>&1 || true

# gom lỗi gọn để đọc
grep -hnE "error CS|Shader error|Error building|BuildFailedException|Exception:|\[Licensing::Client\] Error|Build (succeeded|completed|failed)|ThanhCoBuild" "$R"/unity_*.log | head -300 > "$R/loi_gon.txt" || true
chmod -R a+rwX /w/build /w/du-an/Library 2>/dev/null || true
exit "$ma"
