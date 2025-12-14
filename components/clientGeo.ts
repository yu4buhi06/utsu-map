/**
 * クライアント側でも「500m〜1km」ずらしてから送る（防御的）
 * サーバ側でも再度ずらすので、二重になる可能性がある。
 * ただし「原座標を出さない」目的を優先する。
 */
const R = 6371000;

function toRad(deg: number) {
  return (deg * Math.PI) / 180;
}
function toDeg(rad: number) {
  return (rad * 180) / Math.PI;
}

function randomOffsetLatLng(lat: number, lng: number, minMeters = 500, maxMeters = 1000) {
  const dist = minMeters + Math.random() * (maxMeters - minMeters);
  const brng = Math.random() * 2 * Math.PI;

  const lat1 = toRad(lat);
  const lng1 = toRad(lng);
  const angDist = dist / R;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angDist) +
      Math.cos(lat1) * Math.sin(angDist) * Math.cos(brng)
  );

  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(angDist) * Math.cos(lat1),
      Math.cos(angDist) - Math.sin(lat1) * Math.sin(lat2)
    );

  return { lat: toDeg(lat2), lng: toDeg(lng2) };
}

export function coarsenForPublicClient(lat: number, lng: number) {
  const shifted = randomOffsetLatLng(lat, lng, 500, 1000);
  // 多少丸める（送信値の安定化）
  const round = (n: number) => Math.round(n * 10000) / 10000;
  return { lat: round(shifted.lat), lng: round(shifted.lng) };
}
