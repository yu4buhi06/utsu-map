"use client";
import * as maplibregl from "maplibre-gl";
import React, { useEffect, useMemo, useRef, useState } from "react";
import PostForm from "./PostForm";
import { coarsenForPublicClient } from "./clientGeo";

type Post = {
  id: string;
  created_at: string;
  mood: number;
  comment: string | null;
  lat_public: number;
  lng_public: number;
  mine?: boolean; // ★自分の投稿かどうか（GETで付いてくる）
};

const moodLabel: Record<number, string> = {
  1: "1（最悪）",
  2: "2（悪い）",
  3: "3（普通）",
  4: "4（良い）",
  5: "5（とても良い）",
};

function moodColor(mood: number) {
  if (mood === 1) return "#ef4444";
  if (mood === 2) return "#f97316";
  if (mood === 3) return "#eab308";
  if (mood === 4) return "#22c55e";
  return "#16a34a";
}

function getOrCreateAnonId(): string {
  const key = "utsu_map_anon_id";
  const existing = typeof window !== "undefined" ? window.localStorage.getItem(key) : null;
  if (existing) return existing;

  const id = (crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).toString();
  window.localStorage.setItem(key, id);
  return id;
}

export default function MapView() {
  const mapRef = useRef<maplibregl.Map | null>(null);
  const mapElRef = useRef<HTMLDivElement | null>(null);

  const markersRef = useRef<globalThis.Map<string, maplibregl.Marker>>(
    new globalThis.Map<string, maplibregl.Marker>()
  );

  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(false);

  const [postModalOpen, setPostModalOpen] = useState(false);
  const [pickedLatLng, setPickedLatLng] = useState<{ lat: number; lng: number } | null>(null);

  const anonId = useMemo(() => (typeof window !== "undefined" ? getOrCreateAnonId() : ""), []);

  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: mapElRef.current,
      style: {
        version: 8,
        sources: {
          osm: {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            attribution: "© OpenStreetMap contributors",
          },
        },
        layers: [{ id: "osm", type: "raster", source: "osm" }],
      },
      center: [138.2529, 36.2048],
      zoom: 5,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    map.on("click", (e) => {
      setPickedLatLng({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      setPostModalOpen(true);
    });

    map.on("moveend", () => {
      void loadPostsInView();
    });

    mapRef.current = map;

    void loadPostsInView();

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadPostsInView() {
    const map = mapRef.current;
    if (!map) return;

    const b = map.getBounds();
    const bbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].join(",");

    setLoading(true);
    try {
      // ★ anonId を付けて GET（サーバが mine を付けられる）
      const res = await fetch(
        `/api/posts?bbox=${encodeURIComponent(bbox)}&anon=${encodeURIComponent(anonId)}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (json?.ok) {
        setPosts(json.posts as Post[]);
      }
    } finally {
      setLoading(false);
    }
  }

  // ★削除：あなたの route.ts の DELETE は「URLクエリで id と clientAnonId を読む」形式なので、ここもそれに合わせる
  async function deletePost(id: string) {
    if (!confirm("この投稿を削除しますか？")) return;

    const res = await fetch(
      `/api/posts?id=${encodeURIComponent(id)}&clientAnonId=${encodeURIComponent(anonId)}`,
      { method: "DELETE" }
    );

    const json = await res.json();
    if (!json?.ok) throw new Error(json?.error ?? "削除に失敗しました");

    await loadPostsInView();
  }

  async function postNow(mood: number, comment: string, lat: number, lng: number) {
    const coarse = coarsenForPublicClient(lat, lng);

    const res = await fetch("/api/posts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        lat: coarse.lat,
        lng: coarse.lng,
        mood,
        comment,
        clientAnonId: anonId,
      }),
    });

    const json = await res.json();
    if (!json?.ok) throw new Error(json?.error ?? "投稿に失敗しました");

    await loadPostsInView();
  }

  // render markers whenever posts change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // remove markers not in posts anymore
    const keep = new Set(posts.map((p) => p.id));
    for (const [id, m] of markersRef.current.entries()) {
      if (!keep.has(id)) {
        m.remove();
        markersRef.current.delete(id);
      }
    }

    for (const p of posts) {
      if (markersRef.current.has(p.id)) continue;

      const el = document.createElement("div");
      el.className = "marker";
      el.style.background = moodColor(p.mood);
      el.style.cursor = "pointer";

      // ★XSS安全側：setDOMContent + textContent
      const popupEl = document.createElement("div");
      popupEl.className = "popup";

      const moodEl = document.createElement("div");
      moodEl.className = "mood";
      moodEl.textContent = moodLabel[p.mood] ?? String(p.mood);

      const commentEl = document.createElement("div");
      commentEl.textContent = p.comment ?? "（コメントなし）";

      const dateEl = document.createElement("div");
      dateEl.className = "small";
      dateEl.textContent = new Date(p.created_at).toLocaleDateString("ja-JP");

      popupEl.appendChild(moodEl);
      popupEl.appendChild(commentEl);
      popupEl.appendChild(dateEl);

      // ★自分の投稿だけ「削除」ボタンを出す
      if (p.mine) {
        const del = document.createElement("button");
        del.textContent = "削除";
        del.className = "btn-delete";
        del.style.marginTop = "8px";
        del.style.padding = "6px 10px";
        del.style.border = "1px solid #ddd";
        del.style.borderRadius = "8px";
        del.style.background = "white";
        del.style.cursor = "pointer";

        del.onclick = (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          deletePost(p.id).catch((err) => alert(err.message));
        };
        popupEl.appendChild(del);
      }

      const popup = new maplibregl.Popup({ offset: 12 }).setDOMContent(popupEl);

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([p.lng_public, p.lat_public])
        .setPopup(popup)
        .addTo(map);

      el.addEventListener("click", (ev) => {
        ev.stopPropagation(); // 地図クリック（投稿モーダル）を誤発火させない
        marker.togglePopup();
      });

      markersRef.current.set(p.id, marker);
    }
  }, [posts]);

  function moveToCurrent() {
    if (!navigator.geolocation || !mapRef.current) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        mapRef.current?.flyTo({ center: [pos.coords.longitude, pos.coords.latitude], zoom: 12 });
      },
      () => {
        alert("現在地を取得できませんでした。");
      },
      { enableHighAccuracy: false, maximumAge: 60_000, timeout: 8_000 }
    );
  }

  return (
    <div className="container">
      <div className="header">
        <h1>{process.env.NEXT_PUBLIC_APP_NAME ?? "うつマップ"}</h1>
        <div className="note">
          地図をタップして投稿（位置は500m〜1kmずらして保存）
          {loading ? " / 読込中…" : ""}
        </div>
      </div>

      <div className="map-wrap">
        <div ref={mapElRef} className="map" style={{ width: "100%", height: "calc(100vh - 60px)" }} />

        <div className="fab">
          <button className="btn" onClick={moveToCurrent}>
            現在地へ
          </button>
          <button
            className="btn"
            onClick={() => {
              setPickedLatLng(null);
              setPostModalOpen(true);
            }}
          >
            投稿する
          </button>
        </div>

        {postModalOpen && (
          <div className="modal-backdrop" onClick={() => setPostModalOpen(false)}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
              <PostForm
                pickedLatLng={pickedLatLng}
                onCancel={() => setPostModalOpen(false)}
                onSubmit={async (mood, comment) => {
                  const map = mapRef.current;
                  const center = map?.getCenter();
                  const lat = pickedLatLng?.lat ?? center?.lat;
                  const lng = pickedLatLng?.lng ?? center?.lng;
                  if (typeof lat !== "number" || typeof lng !== "number") {
                    throw new Error("位置が取得できませんでした。");
                  }
                  await postNow(mood, comment, lat, lng);
                  setPostModalOpen(false);
                }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}