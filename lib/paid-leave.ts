/**
 * 有給残日数の計算（先入れ先出し: 期限の近い付与から先に使う）。
 * 画面・月報Excel・有給管理簿のすべてでこの計算を使い、日数の食い違いを防ぐ。
 */

type DateLike = string | Date;

export type PaidLeaveGrant = {
  grant_date: DateLike;
  expiry_date: DateLike;
  granted_days: number | string;
};

export type PaidLeaveSummary = {
  total_granted: number;
  used_days: number;
  remaining_days: number;
};

type Bucket = {
  grantDate: string;
  expiryDate: string;
  granted: number;
  remaining: number;
};

/** 日付を "YYYY-MM-DD" に揃える（この形式なら文字列のまま前後を比較できる） */
function toDateStr(value: DateLike): string {
  return value instanceof Date
    ? value.toISOString().slice(0, 10)
    : value.slice(0, 10);
}

/** 日本時間での今日の日付 ("YYYY-MM-DD")。サーバーの時刻設定に左右されない。 */
export function todayInJapan(now: Date = new Date()): string {
  // 日本は夏時間がなく、常に協定世界時 +9 時間
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * 付与日から2年間有効とした場合の有効期限（2年後の前日）を返す。
 * 例: 2026-05-01 → 2028-04-30。入力途中などで日付として読めない場合は空文字。
 */
export function defaultExpiryDate(grantDate: string): string {
  const match = grantDate.match(/^([12]\d{3})-(\d{2})-(\d{2})$/);
  if (!match) return "";
  const [y, m, d] = match.slice(1).map(Number);
  return new Date(Date.UTC(y + 2, m - 1, d - 1)).toISOString().slice(0, 10);
}

/**
 * 有給を取得した日ごとに、どの付与から使ったかを割り当てる。
 *
 * 1. 取得日が有効期間内の付与のうち、期限の近いものから引く
 * 2. 引ききれない分は、取得日より後の付与から引く（前借り扱い）
 *
 * 取得日の時点で期限切れの付与からは引かない。
 */
function allocate(grants: PaidLeaveGrant[], usedDates: DateLike[]): Bucket[] {
  const buckets = grants
    .map((g) => ({
      grantDate: toDateStr(g.grant_date),
      expiryDate: toDateStr(g.expiry_date),
      granted: Number(g.granted_days),
      remaining: Number(g.granted_days),
    }))
    .sort(
      (a, b) =>
        a.expiryDate.localeCompare(b.expiryDate) ||
        a.grantDate.localeCompare(b.grantDate)
    );

  // targets の先頭から順に引き、引ききれなかった日数を返す
  const deduct = (targets: Bucket[], days: number): number => {
    let rest = days;
    for (const b of targets) {
      const d = Math.min(rest, b.remaining);
      b.remaining -= d;
      rest -= d;
    }
    return rest;
  };

  const unassigned: { date: string; days: number }[] = [];
  for (const date of usedDates.map(toDateStr).sort()) {
    const usable = buckets.filter(
      (b) => b.grantDate <= date && date <= b.expiryDate
    );
    const rest = deduct(usable, 1);
    if (rest > 0) unassigned.push({ date, days: rest });
  }

  // 前借り分は、通常の取得をすべて割り当てた後に引く
  for (const { date, days } of unassigned) {
    deduct(buckets.filter((b) => b.grantDate > date), days);
  }

  return buckets;
}

/** today 時点で有効期限内の付与について、付与合計・取得済み・残日数を返す */
export function summarizePaidLeave(
  grants: PaidLeaveGrant[],
  usedDates: DateLike[],
  today: string = todayInJapan()
): PaidLeaveSummary {
  const valid = allocate(grants, usedDates).filter((b) => b.expiryDate >= today);
  const totalGranted = valid.reduce((sum, b) => sum + b.granted, 0);
  const remainingDays = valid.reduce((sum, b) => sum + b.remaining, 0);
  return {
    total_granted: totalGranted,
    used_days: totalGranted - remainingDays,
    remaining_days: remainingDays,
  };
}

/** 指定した付与日の時点で、それ以前の付与から繰り越される日数を返す */
export function calcCarryoverDays(
  grants: PaidLeaveGrant[],
  usedDates: DateLike[],
  grantDate: DateLike
): number {
  const base = toDateStr(grantDate);
  return summarizePaidLeave(
    grants.filter((g) => toDateStr(g.grant_date) < base),
    usedDates.filter((d) => toDateStr(d) < base),
    base
  ).remaining_days;
}
