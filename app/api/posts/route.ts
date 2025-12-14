import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { coarsenForPublic, isValidLatLng } from "@/lib/geo";
import { violatesBasicRules } from "@/lib/moderation";

export const runtime = "nodejs"; // service role key を使うので node 推奨

type PostRow = {
  id: string;
  created_at: string;
  mood: number;
  comment: string | null;
  lat_public: number;
  lng_public: number;
  client_anon_id?: string; // select するけど返さない
};

function getTodayRangeJST(now = new Date()) {
  const parts = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const y = Number(parts.find((p) => p.type === "year")!.value);
  const m = Number(parts.find((p) => p.type === "month")!.value);
  const d = Number(parts.find((p) => p.type === "day")!.value);

  // JST 0:00 を UTC に直す（JST=UTC+9）
  const utcStartMs = Date.UTC(y, m - 1, d, 0, 0, 0) - 9 * 60 * 60 * 1000;
  const utcEndMs = utcStartMs + 24 * 60 * 60 * 1000;

  return {
    fromISO: new Date(utcStartMs).toISOString(),
    toISO: new Date(utcEndMs).toISOString(),
  };
}

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);

    const bbox = url.searchParams.get("bbox"); // minLng,minLat,maxLng,maxLat
    const clientAnonId = url.searchParams.get("anon") ?? "";

    let minLng = 122,
      minLat = 20,
      maxLng = 154,
      maxLat = 46; // default: Japan-ish

    if (bbox) {
      const parts = bbox.split(",").map(Number);
      if (parts.length === 4 && parts.every(Number.isFinite)) {
        [minLng, minLat, maxLng, maxLat] = parts;
      }
    }

    // clamp (defensive)
    minLng = Math.max(122, Math.min(154, minLng));
    maxLng = Math.max(122, Math.min(154, maxLng));
    minLat = Math.max(20, Math.min(46, minLat));
    maxLat = Math.max(20, Math.min(46, maxLat));

    // 今日(JST)の範囲だけ返す = 0時を跨ぐと「消える」
    const { fromISO, toISO } = getTodayRangeJST();

    const sb = supabaseAdmin();

    const { data, error } = await sb
      .from("posts")
      .select("id, created_at, mood, comment, lat_public, lng_public, client_anon_id")
      .eq("is_hidden", false)
      .gte("created_at", fromISO)
      .lt("created_at", toISO)
      .gte("lat_public", Math.min(minLat, maxLat))
      .lte("lat_public", Math.max(minLat, maxLat))
      .gte("lng_public", Math.min(minLng, maxLng))
      .lte("lng_public", Math.max(minLng, maxLng))
      .order("created_at", { ascending: false })
      .limit(500);

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    const posts = (data ?? []).map((p: PostRow & { client_anon_id?: string }) => ({
      id: p.id,
      created_at: p.created_at,
      mood: p.mood,
      comment: p.comment,
      lat_public: p.lat_public,
      lng_public: p.lng_public,
      mine: clientAnonId !== "" && p.client_anon_id === clientAnonId,
    }));

    return NextResponse.json({ ok: true, posts });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message ?? "unknown" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const lat = body?.lat;
    const lng = body?.lng;
    const mood = body?.mood;
    const comment = (body?.comment ?? "").toString();
    const clientAnonId = (body?.clientAnonId ?? "").toString();

    if (!clientAnonId || clientAnonId.length < 10) {
      return NextResponse.json({ ok: false, error: "clientAnonId is required" }, { status: 400 });
    }

    if (!isValidLatLng(lat, lng)) {
      return NextResponse.json({ ok: false, error: "invalid lat/lng" }, { status: 400 });
    }

    const moodNum = Number(mood);
    if (!Number.isInteger(moodNum) || moodNum < 1 || moodNum > 5) {
      return NextResponse.json({ ok: false, error: "mood must be 1..5" }, { status: 400 });
    }

    if (comment.length > 200) {
      return NextResponse.json({ ok: false, error: "comment too long (max 200)" }, { status: 400 });
    }

    const violation = violatesBasicRules(comment);
    if (violation) {
      return NextResponse.json({ ok: false, error: violation }, { status: 400 });
    }

    const sb = supabaseAdmin();

    // rate limit: same anonId <= 1 per 60 sec
    const { data: recent, error: recentErr } = await sb
      .from("posts")
      .select("created_at")
      .eq("client_anon_id", clientAnonId)
      .order("created_at", { ascending: false })
      .limit(1);

    if (recentErr) {
      return NextResponse.json({ ok: false, error: recentErr.message }, { status: 500 });
    }

    if (recent && recent[0]?.created_at) {
      const last = new Date(recent[0].created_at).getTime();
      if (Date.now() - last < 60_000) {
        return NextResponse.json({ ok: false, error: "投稿が速すぎます（60秒に1回まで）" }, { status: 429 });
      }
    }

    // coarsen (server-side, authoritative)
    const { lat_public, lng_public } = coarsenForPublic(lat, lng);

    const { data, error } = await sb
      .from("posts")
      .insert({
        mood: moodNum,
        comment: comment ? comment : null,
        lat_public,
        lng_public,
        client_anon_id: clientAnonId,
      })
      .select("id, created_at, mood, comment, lat_public, lng_public")
      .single();

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, post: data });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message ?? "unknown" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    // まず JSON body を試す（MapView 側はこれで送る）
    let id = "";
    let clientAnonId = "";

    try {
      const body = await req.json();
      id = (body?.id ?? "").toString();
      clientAnonId = (body?.clientAnonId ?? "").toString();
    } catch {
      // body が無い/読めない時は URL クエリも許容
      const url = new URL(req.url);
      id = (url.searchParams.get("id") ?? "").toString();
      clientAnonId = (url.searchParams.get("clientAnonId") ?? "").toString();
    }

    if (!id) {
      return NextResponse.json({ ok: false, error: "id is required" }, { status: 400 });
    }
    if (!clientAnonId || clientAnonId.length < 10) {
      return NextResponse.json({ ok: false, error: "clientAnonId is required" }, { status: 400 });
    }

    const sb = supabaseAdmin();

    // “削除”はソフト削除（is_hidden=true）。他人の投稿は一致しないので消せない。
    const { data, error } = await sb
      .from("posts")
      .update({ is_hidden: true })
      .eq("id", id)
      .eq("client_anon_id", clientAnonId)
      .select("id")
      .maybeSingle();

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ ok: false, error: "削除できません（権限なし）" }, { status: 403 });
    }

    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message ?? "unknown" }, { status: 500 });
  }
}