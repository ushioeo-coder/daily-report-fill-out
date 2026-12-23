"use client";

import { useCallback, useEffect, useState } from "react";
import type { AutoGrantNotice as Notice, AutoGrantPlan } from "@/lib/auto-grant-job";

function formatDate(date: string): string {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return `${y}年${m}月${d}日`;
}

/** 自動付与の通知。管理者の全画面の上部に、確認するまで表示する。 */
export function AutoGrantNotice() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [held, setHeld] = useState<AutoGrantPlan[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/paid-leave/auto");
      if (!res.ok) throw new Error();
      const data: { notices: Notice[]; plan: AutoGrantPlan[] } = await res.json();
      setNotices(data.notices);
      setHeld(data.plan.filter((p) => p.held_by));
    } catch {
      setError("有給の自動付与の通知を取得できませんでした。");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function post(body: Record<string, string>) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/paid-leave/auto", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error();
      await load();
    } catch {
      setError("処理に失敗しました。もう一度お試しください。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {error && (
        <p className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>
      )}

      {notices.length > 0 && (
        <section className="mb-4 rounded-lg border border-blue-300 bg-blue-50 px-4 py-3 text-sm text-gray-800">
          <h2 className="font-semibold text-blue-900">有給を自動で付与しました（{notices.length}件）</h2>
          <ul className="mt-2 space-y-1">
            {notices.map((n) => (
              <li key={`${n.employee_id}-${n.due_date}`}>
                {n.employee_id}　{n.name}：{formatDate(n.due_date)}付与　<b>{Number(n.granted_days)}日</b>
                {n.note?.includes("要確認") && (
                  <span className="ml-2 text-red-700">
                    {n.note.replace("自動付与", "")} 8割未満は法律上の付与義務がありません
                  </span>
                )}
              </li>
            ))}
          </ul>
          <button
            // 表示中の通知までを確認済みにする（この間に増えた通知は残る）
            onClick={() => post({ action: "read", read_at: notices[0].created_at })}
            disabled={busy}
            className="mt-3 rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
          >
            確認しました
          </button>
        </section>
      )}

      {held.length > 0 && (
        <section className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-gray-800">
          <h2 className="font-semibold text-amber-900">有給の自動付与を見送っています（要確認）</h2>
          <p className="mt-1 text-xs text-gray-700">
            前回の付与から10か月たっていません。「ユーザー管理」の入社日を確認し、付与が必要なら「有給管理」で登録してください。
          </p>
          <ul className="mt-2 space-y-1">
            {held.map((p) => (
              <li key={p.user_id} className="flex flex-wrap items-center gap-x-3">
                <span>
                  {p.employee_id}　{p.name}：{formatDate(p.due!.date)}付与予定　{p.due!.days}日（前回 {formatDate(p.held_by!)}）
                </span>
                <button
                  onClick={() => {
                    if (confirm(`${p.name} さんの ${formatDate(p.due!.date)} の付与を行わないことにします。よろしいですか？`)) {
                      void post({ action: "skip", user_id: p.user_id, due_date: p.due!.date });
                    }
                  }}
                  disabled={busy}
                  className="rounded px-2 py-1 text-xs text-red-600 hover:bg-red-100 disabled:opacity-40"
                >
                  今回は付与しない
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
