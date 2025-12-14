"use client";

import React, { useMemo, useState } from "react";

const moodOptions = [
  { value: 1, label: "1（最悪）" },
  { value: 2, label: "2（悪い）" },
  { value: 3, label: "3（普通）" },
  { value: 4, label: "4（良い）" },
  { value: 5, label: "5（とても良い）" },
] as const;

export default function PostForm({
  pickedLatLng,
  onSubmit,
  onCancel,
}: {
  pickedLatLng: { lat: number; lng: number } | null;
  onSubmit: (mood: number, comment: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [mood, setMood] = useState<number>(3);
  const [comment, setComment] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>("");

  const hint = useMemo(() => {
    if (!pickedLatLng) return "地図中心付近で投稿します（位置は保存前に500m〜1kmずらします）";
    return "タップした位置付近で投稿します（位置は保存前に500m〜1kmずらします）";
  }, [pickedLatLng]);

  return (
    <div>
      <h2>投稿</h2>

      <div className="row" style={{ marginBottom: 10 }}>
        <div className="label">調子（必須）</div>
        {moodOptions.map((o) => (
          <label key={o.value} className="radio">
            <input
              type="radio"
              name="mood"
              checked={mood === o.value}
              onChange={() => setMood(o.value)}
              disabled={busy}
            />
            {o.label}
          </label>
        ))}
      </div>

      <div className="label">コメント（公開・最大200文字）</div>
      <textarea
        className="textarea"
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        disabled={busy}
        placeholder="例：寒いので身体が固まる"
        maxLength={200}
      />

      <div className="small" style={{ marginTop: 6 }}>
        {hint}
      </div>

      {err && (
        <div className="small" style={{ marginTop: 8, color: "#b91c1c", opacity: 1 }}>
          {err}
        </div>
      )}

      <div className="actions">
        <button className="btn" onClick={onCancel} disabled={busy}>
          キャンセル
        </button>
        <button
          className="btn"
          onClick={async () => {
            setErr("");
            setBusy(true);
            try {
              await onSubmit(mood, comment.trim());
            } catch (e: any) {
              setErr(e?.message ?? "投稿に失敗しました");
            } finally {
              setBusy(false);
            }
          }}
          disabled={busy}
        >
          送信
        </button>
      </div>
    </div>
  );
}
