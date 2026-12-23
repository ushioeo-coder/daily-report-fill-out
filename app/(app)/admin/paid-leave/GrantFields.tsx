"use client";

import { defaultExpiryDate } from "@/lib/paid-leave";

/** 付与の入力内容（新規登録と編集で共通） */
export type GrantDraft = {
  grantDate: string;
  grantedDays: string;
  expiryDate: string;
  note: string;
};

export const EMPTY_DRAFT: GrantDraft = {
  grantDate: "",
  grantedDays: "10",
  expiryDate: "",
  note: "",
};

/** 必須項目がすべて入力されているか */
export function isDraftComplete(draft: GrantDraft): boolean {
  return Boolean(draft.grantDate && draft.grantedDays && draft.expiryDate);
}

/** API に送る形に変換する */
export function draftToBody(draft: GrantDraft) {
  return {
    grant_date: draft.grantDate,
    granted_days: Number(draft.grantedDays),
    expiry_date: draft.expiryDate,
    note: draft.note || null,
  };
}

const INPUT_CLASS =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-normal text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";
const LABEL_CLASS = "block text-xs font-medium text-gray-600";

/** 付与年月日・付与日数・有効期限・備考の入力欄 */
export function GrantFields({
  draft,
  onChange,
}: {
  draft: GrantDraft;
  onChange: (draft: GrantDraft) => void;
}) {
  function changeGrantDate(grantDate: string) {
    // 有効期限が空か自動入力のままなら、新しい付与日に合わせて入れ直す。
    // 手で変えた有効期限は上書きしない。
    const isAuto =
      !draft.expiryDate || draft.expiryDate === defaultExpiryDate(draft.grantDate);
    onChange({
      ...draft,
      grantDate,
      expiryDate: isAuto ? defaultExpiryDate(grantDate) : draft.expiryDate,
    });
  }

  const required = <span className="text-red-500">*</span>;

  return (
    <>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <label className={LABEL_CLASS}>
          <span className="mb-1 block">付与年月日 {required}</span>
          <input
            type="date"
            value={draft.grantDate}
            onChange={(e) => changeGrantDate(e.target.value)}
            className={INPUT_CLASS}
          />
        </label>
        <label className={LABEL_CLASS}>
          <span className="mb-1 block">付与日数 {required}</span>
          <input
            type="number"
            step="0.5"
            min="0.5"
            max="40"
            value={draft.grantedDays}
            onChange={(e) => onChange({ ...draft, grantedDays: e.target.value })}
            className={INPUT_CLASS}
          />
        </label>
        <label className={LABEL_CLASS}>
          <span className="mb-1 block">有効期限 {required}</span>
          <input
            type="date"
            value={draft.expiryDate}
            onChange={(e) => onChange({ ...draft, expiryDate: e.target.value })}
            className={INPUT_CLASS}
          />
        </label>
        <label className={LABEL_CLASS}>
          <span className="mb-1 block">備考（任意）</span>
          <input
            type="text"
            value={draft.note}
            onChange={(e) => onChange({ ...draft, note: e.target.value })}
            className={INPUT_CLASS}
            placeholder="例: 2026年度付与分"
          />
        </label>
      </div>
      <p className="mt-2 text-xs text-gray-500">
        付与年月日を入れると、有効期限に2年後の前日が自動で入ります。手で変えた有効期限はそのまま残ります。
      </p>
    </>
  );
}
