import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";
import { summarizePaidLeave } from "@/lib/paid-leave";
import { UUID_RE } from "@/lib/validation";

// 日付形式チェック用の正規表現
// 例: "2026-03-17" のような YYYY-MM-DD 形式
const DATE_RE = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/;

/** 付与内容の入力チェック（登録・編集で共通）。問題があればエラー文、なければ null を返す */
function validateGrant(body: Record<string, unknown>): string | null {
  const { grant_date, granted_days, expiry_date } = body;
  if (!grant_date || granted_days == null || !expiry_date) {
    return "grant_date, granted_days, expiry_date は必須です。";
  }
  if (
    typeof grant_date !== "string" ||
    typeof expiry_date !== "string" ||
    !DATE_RE.test(grant_date) ||
    !DATE_RE.test(expiry_date)
  ) {
    return "日付は YYYY-MM-DD 形式で指定してください。";
  }
  if (expiry_date < grant_date) {
    return "有効期限は付与年月日以降の日付にしてください。";
  }
  // 付与日数は 0より大きく40以下（労基法の上限を考慮）
  if (typeof granted_days !== "number" || !(granted_days > 0 && granted_days <= 40)) {
    return "付与日数は 0より大きく40以下の数値で指定してください。";
  }
  return null;
}

/**
 * GET /api/paid-leave?user_id=uuid
 * 管理者のみ: 指定社員の有給付与一覧・使用日数・残日数を返す
 */
export async function GET(req: NextRequest) {
  // セッション確認（ログイン済みか）
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "認証が必要です。" }, { status: 401 });
  }
  // 管理者権限チェック
  if (session.role !== "admin") {
    return NextResponse.json({ error: "権限がありません。" }, { status: 403 });
  }

  const userId = req.nextUrl.searchParams.get("user_id");
  if (!userId || !UUID_RE.test(userId)) {
    return NextResponse.json({ error: "有効な user_id が必要です。" }, { status: 400 });
  }

  // 有給付与一覧を取得（新しい順）
  const { data: grants, error: grantsError } = await supabase
    .from("paid_leave_grants")
    .select("id, user_id, grant_date, granted_days, expiry_date, note")
    .eq("user_id", userId)
    .order("grant_date", { ascending: false });

  if (grantsError) {
    return NextResponse.json(
      { error: "有給付与情報の取得に失敗しました。" },
      { status: 500 }
    );
  }

  // 有給取得日数（出勤区分が「有給」の日報件数）
  const { data: usedReports, error: usedError } = await supabase
    .from("daily_reports")
    .select("report_date")
    .eq("user_id", userId)
    .eq("attendance_type", "有給");

  if (usedError) {
    return NextResponse.json(
      { error: "有給取得情報の取得に失敗しました。" },
      { status: 500 }
    );
  }

  const usedReportRows = Array.isArray(usedReports)
    ? (usedReports as { report_date: string | Date }[])
    : [];
  const grantRows = Array.isArray(grants)
    ? (grants as { id: string; user_id: string; grant_date: string | Date; granted_days: number | string; expiry_date: string | Date; note?: string | null }[])
    : [];

  const summary = summarizePaidLeave(
    grantRows,
    usedReportRows.map((r) => r.report_date)
  );

  return NextResponse.json({
    grants: grantRows,
    ...summary,
  });
}

/**
 * POST /api/paid-leave
 * body: { user_id, grant_date, granted_days, expiry_date, note? }
 * 管理者のみ: 有給付与を登録
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "認証が必要です。" }, { status: 401 });
  }
  if (session.role !== "admin") {
    return NextResponse.json({ error: "権限がありません。" }, { status: 403 });
  }

  // リクエストボディ（送られてきたデータ）を解析
  const body = await req.json().catch(() => null);
  const { user_id, grant_date, granted_days, expiry_date, note } = body ?? {};

  if (!user_id || !UUID_RE.test(user_id)) {
    return NextResponse.json(
      { error: "user_id の形式が不正です。" },
      { status: 400 }
    );
  }
  const invalid = validateGrant(body);
  if (invalid) {
    return NextResponse.json({ error: invalid }, { status: 400 });
  }

  // DBに有給付与を登録
  const { data, error } = await supabase
    .from("paid_leave_grants")
    .insert({ user_id, grant_date, granted_days, expiry_date, note: note ?? null })
    .select()
    .single();

  if (error) {
    return NextResponse.json(
      { error: "有給付与の登録に失敗しました。" },
      { status: 500 }
    );
  }

  // 201 Created = 「新しいデータを作成しました」を表すHTTPステータスコード
  return NextResponse.json(data, { status: 201 });
}

/**
 * PATCH /api/paid-leave
 * body: { id, grant_date, granted_days, expiry_date, note? }
 * 管理者のみ: 登録済みの有給付与を修正（対象の社員は変更できない）
 */
export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "認証が必要です。" }, { status: 401 });
  }
  if (session.role !== "admin") {
    return NextResponse.json({ error: "権限がありません。" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const { id, grant_date, granted_days, expiry_date, note } = body ?? {};

  if (!id || !UUID_RE.test(id)) {
    return NextResponse.json({ error: "id の形式が不正です。" }, { status: 400 });
  }
  const invalid = validateGrant(body);
  if (invalid) {
    return NextResponse.json({ error: invalid }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("paid_leave_grants")
    .update({ grant_date, granted_days, expiry_date, note: note ?? null })
    .eq("id", id)
    .select()
    .single();

  if (error) {
    return NextResponse.json(
      { error: "有給付与の修正に失敗しました。" },
      { status: 500 }
    );
  }
  // 別の人が先に削除していた場合など
  if (!data) {
    return NextResponse.json(
      { error: "対象の付与記録が見つかりません。" },
      { status: 404 }
    );
  }

  return NextResponse.json(data);
}

/**
 * DELETE /api/paid-leave?id=uuid
 * 管理者のみ: 有給付与記録を削除
 */
export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "認証が必要です。" }, { status: 401 });
  }
  if (session.role !== "admin") {
    return NextResponse.json({ error: "権限がありません。" }, { status: 403 });
  }

  const id = req.nextUrl.searchParams.get("id");
  if (!id || !UUID_RE.test(id)) {
    return NextResponse.json(
      { error: "削除対象の id は必須です。" },
      { status: 400 }
    );
  }

  const { error } = await supabase
    .from("paid_leave_grants")
    .delete()
    .eq("id", id);

  if (error) {
    return NextResponse.json(
      { error: "有給付与の削除に失敗しました。" },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
