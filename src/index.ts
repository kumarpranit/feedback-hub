/* =======================
   ENV + HELPERS
======================= */

type Env = {
  feedback_hub_db: D1Database;
  AI: Ai;
  VECTORIZE: VectorizeIndex;
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "access-control-allow-origin": "*",
    },
  });
}

/* =======================
   TYPES
======================= */

type FeedbackRow = {
  id: string;
  created_at: string;
  source: string;
  raw_text: string;
  theme: string;
  sentiment: string;
  urgency: string;
  value_signal: string;
};

/* =======================
   MOCK DATA
======================= */

function makeMockFeedback(count = 120): FeedbackRow[] {
  const sources = ["Support", "GitHub", "Discord", "Email", "X/Twitter"];
  const themes = [
    "Performance",
    "Auth/Login",
    "Export/Reporting",
    "Docs",
    "Pricing/Billing",
    "UX/UI",
  ];
  const sentiments = ["positive", "neutral", "negative"] as const;
  const urgencies = ["low", "medium", "high"] as const;
  const values = [
    "retention_risk",
    "revenue_risk",
    "adoption_friction",
    "none",
  ] as const;

  const now = Date.now();
  const rows: FeedbackRow[] = [];

  for (let i = 0; i < count; i++) {
    const createdAt = new Date(
      now - Math.floor(Math.random() * 30 * 24 * 60 * 60 * 1000)
    );

    rows.push({
      id: crypto.randomUUID(),
      created_at: createdAt.toISOString(),
      source: sources[Math.floor(Math.random() * sources.length)],
      raw_text: `Sample feedback item ${i + 1}`,
      theme: themes[Math.floor(Math.random() * themes.length)],
      sentiment: sentiments[Math.floor(Math.random() * sentiments.length)],
      urgency: urgencies[Math.floor(Math.random() * urgencies.length)],
      value_signal: values[Math.floor(Math.random() * values.length)],
    });
  }

  return rows;
}

/* =======================
   WORKER
======================= */

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    /* ---------- SEED ---------- */
    if (url.pathname === "/api/seed" && request.method === "POST") {
      const rows = makeMockFeedback(200);

      // Reset DB
      await env.feedback_hub_db.exec("DELETE FROM feedback");

      // Insert into D1
      const stmt = env.feedback_hub_db.prepare(
        `INSERT INTO feedback
         (id, created_at, source, raw_text, theme, sentiment, urgency, value_signal)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );

      await env.feedback_hub_db.batch(
        rows.map((r) =>
          stmt.bind(
            r.id,
            r.created_at,
            r.source,
            r.raw_text,
            r.theme,
            r.sentiment,
            r.urgency,
            r.value_signal
          )
        )
      );

      /* ----- VECTORIZE UPSERT ----- */

      const texts = rows.map(
        (r) => `${r.theme} | ${r.urgency} | ${r.sentiment} | ${r.raw_text}`
      );

      const embeddingResult = await env.AI.run(
        "@cf/baai/bge-small-en-v1.5",
        { text: texts }
      );

      const vectors = (embeddingResult as { data: number[][] }).data.map(
        (values, i) => ({
          id: rows[i].id,
          values,
          metadata: {
            source: rows[i].source,
            theme: rows[i].theme,
            sentiment: rows[i].sentiment,
            urgency: rows[i].urgency,
            created_at: rows[i].created_at,
          },
        })
      );

      await env.VECTORIZE.upsert(vectors);

      return json({ ok: true, inserted: rows.length });
    }

    /* ---------- METRICS ---------- */
    if (url.pathname === "/api/metrics") {
      const range = (url.searchParams.get("range") ?? "7d") as "7d" | "30d";
      const days = range === "30d" ? 30 : 7;
      const since = new Date(
        Date.now() - days * 24 * 60 * 60 * 1000
      ).toISOString();

      const total = await env.feedback_hub_db
        .prepare("SELECT COUNT(*) AS n FROM feedback WHERE created_at >= ?")
        .bind(since)
        .first<{ n: number }>();

      const negative = await env.feedback_hub_db
        .prepare(
          "SELECT COUNT(*) AS n FROM feedback WHERE created_at >= ? AND sentiment = 'negative'"
        )
        .bind(since)
        .first<{ n: number }>();

      const highUrgency = await env.feedback_hub_db
        .prepare(
          "SELECT COUNT(*) AS n FROM feedback WHERE created_at >= ? AND urgency = 'high'"
        )
        .bind(since)
        .first<{ n: number }>();

      const highValue = await env.feedback_hub_db
        .prepare(
          "SELECT COUNT(*) AS n FROM feedback WHERE created_at >= ? AND value_signal IN ('retention_risk','revenue_risk')"
        )
        .bind(since)
        .first<{ n: number }>();

      const themes = await env.feedback_hub_db
        .prepare(
          `SELECT theme, COUNT(*) AS count
           FROM feedback
           WHERE created_at >= ?
           GROUP BY theme
           ORDER BY count DESC
           LIMIT 6`
        )
        .bind(since)
        .all<{ theme: string; count: number }>();

      return json({
        range,
        totals: {
          feedback_count: total?.n ?? 0,
          negative_pct: total?.n
            ? Math.round(((negative?.n ?? 0) / total.n) * 100)
            : 0,
          high_urgency: highUrgency?.n ?? 0,
          high_value: highValue?.n ?? 0,
        },
        top_themes: themes.results ?? [],
      });
    }

    /* ---------- SEARCH ---------- */
    if (url.pathname === "/api/search") {
      const q = (url.searchParams.get("q") ?? "").trim();
      const topK = Math.min(Number(url.searchParams.get("topK") ?? 8), 20);

      if (!q) return json({ ok: true, q, results: [] });

      const emb = await env.AI.run("@cf/baai/bge-small-en-v1.5", { text: [q] });
      const queryVector = (emb as { data: number[][] }).data[0];

      const matches = await env.VECTORIZE.query(queryVector, {
        topK,
        returnMetadata: "all",
      });

      const ids = (matches.matches ?? []).map((m: any) => m.id);
      if (!ids.length) return json({ ok: true, q, results: [] });

      const placeholders = ids.map(() => "?").join(",");
      const rows = await env.feedback_hub_db
        .prepare(`SELECT * FROM feedback WHERE id IN (${placeholders})`)
        .bind(...ids)
        .all<any>();

      const byId = new Map(rows.results.map((r: any) => [r.id, r]));

      const results = (matches.matches ?? []).map((m: any) => ({
        id: m.id,
        score: m.score,
        metadata: m.metadata,
        feedback: byId.get(m.id) ?? null,
      }));

      return json({ ok: true, q, results });
    }

    return new Response("Not Found", { status: 404 });
  },
};
