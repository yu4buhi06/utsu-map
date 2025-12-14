/**
 * 位置を「500m〜1km」ずらして、公開用座標を作る（原座標は保存しない前提）
 * - random distance in [min, max] meters
 * - random bearing
 * - then round to 4 decimals（約11m）で安定化
 */

const R = 6371000; // earth radius (m)

function toRad(deg: number) {
  return (deg * Math.PI) / 180;
}
function toDeg(rad: number) {
  return (rad * 180) / Math.PI;
}

export function randomOffsetLatLng(
  lat: number,
  lng: number,
  minMeters = 500,
  maxMeters = 1000
) {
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

export function roundCoord(n: number, decimals = 4) {
  const p = Math.pow(10, decimals);
  return Math.round(n * p) / p;
}

export function coarsenForPublic(lat: number, lng: number) {
  // 1) 500m〜1km ずらす（最低 500m を保証）
  const shifted = randomOffsetLatLng(lat, lng, 500, 1000);

  // 2) 少し丸めて安定化（表示がぶれすぎない）
  return {
    lat_public: roundCoord(shifted.lat, 4),
    lng_public: roundCoord(shifted.lng, 4),
  };
}

/** 簡易バリデーション（日本付近の緯度経度として妥当か） */
export function isValidLatLng(lat: unknown, lng: unknown): lat is number {
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < 20 || lat > 46) return false;
  if (lng < 122 || lng > 154) return false;
  return true;
}
