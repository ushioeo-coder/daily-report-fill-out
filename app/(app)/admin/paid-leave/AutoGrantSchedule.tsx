"use client";

import { useEffect, useState } from "react";
import type { AutoGrantPlan } from "@/lib/auto-grant-job";

function formatDate(date: string): string {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return `${y}年${m}月${d}日`;
}

/** 自動付与のルールと、社員ごとの次回予定 */
export function AutoGrantSchedule() {
  const [plan, setPlan] = useState<AutoGrantPlan[]>([]);

  useEffect(() => {
    // 取得できない場合のエラーは、画面上部の通知欄に表示される
    fetch("/api/paid-leave/auto")
      .then((r) => (r.ok ? r.json() : { plan: [] }))
      .then((d) => setPlan(d.plan))
      .catch(() => {});
  }, []);

  const upcoming = plan.filter((p) => p.next);
  const noHireDate = plan.filter((p) => !p.hire_date && p.role !== "admin");

  return (
    <div className="mb-6 rounded-xl border bg-white p-5 shadow-sm">
      <h2 className="text-sm font-semibold text-gray-700">自動付与</h2>
      <p className="mt-1 text-xs text-gray-500">
        入社6か月後の月の1日に最初の10日を付与し、以後は毎年同じ月の1日に、勤続年数に応じた法定日数を付与します。
      </p>
      {noHireDate.length > 0 && (
        <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          入社日が未登録のため、自動付与されません：
          {noHireDate.map((p) => `${p.employee_id} ${p.name}`).join("、")}
          （「ユーザー管理」で登録してください）
        </p>
      )}
      {upcoming.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-xs font-semibold text-gray-700">次回の付与予定を見る</summary>
          <ul className="mt-2 divide-y rounded-lg border">
            {upcoming.map((p) => (
              <li key={p.user_id} className="flex flex-wrap gap-x-4 px-3 py-2 text-gray-700">
                <span>{p.employee_id}　{p.name}</span>
                <span>{formatDate(p.next!.date)}　{p.next!.days}日</span>
                <span className="text-xs text-gray-500">入社日 {formatDate(p.hire_date!)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
