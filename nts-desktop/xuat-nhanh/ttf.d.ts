// Tệp phông đóng kèm vào phần lõi dưới dạng chuỗi base64 (tsup loader ".ttf": "base64").
declare module "*.ttf" {
  const duLieu: string;
  export default duLieu;
}
