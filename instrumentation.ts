/** サーバー起動時に Next.js から1回だけ呼ばれる */
export async function register() {
  // 開発中のパソコンから本番のデータに付与しないよう、本番サーバーでだけ動かす
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;

  const { runAutoGrant } = await import("@/lib/auto-grant-job");
  const run = async () => {
    try {
      const count = await runAutoGrant();
      if (count > 0) console.log(`[自動付与] ${count}人に有給を付与しました`);
    } catch (err) {
      // 失敗しても1時間後にやり直すため、サーバーは止めない
      console.error("[自動付与] エラー:", err instanceof Error ? err.message : err);
    }
  };

  // 付与済みの分は飛ばすので、1時間ごとに確認しても二重にはならない
  void run();
  setInterval(run, 60 * 60 * 1000);
}
