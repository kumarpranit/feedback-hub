import { useEffect, useMemo, useState } from "react";

/* -------------------- Types -------------------- */

type Metrics = {
  range: string;
  totals: {
    feedback_count: number;
    negative_pct: number;
    high_urgency: number;
    high_value: number;
  };
  top_themes: { theme: string; count: number }[];
};

type SearchResult = {
  id: string;
  score: number;
  metadata: Record<string, any>;
  feedback: {
    id: string;
    created_at: string;
    source: string;
    raw_text: string;
    theme: string;
    sentiment: string;
    urgency: string;
    value_signal: string;
  } | null;
};

/* -------------------- Utils -------------------- */

function classNames(...xs: Array<string | false | undefined | null>) {
  return xs.filter(Boolean).join(" ");
}

/* -------------------- Skeleton -------------------- */

function SkeletonCard() {
  return (
    <div className="rounded-lg bg-white p-4 shadow">
      <div className="h-4 w-24 rounded bg-gray-200 animate-pulse" />
      <div className="mt-3 h-7 w-16 rounded bg-gray-200 animate-pulse" />
      <div className="mt-2 h-3 w-20 rounded bg-gray-200 animate-pulse" />
    </div>
  );
}

/* -------------------- App -------------------- */

export default function App() {
  const [range, setRange] = useState<"7d" | "30d">("7d");
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetch(`/api/metrics?range=${range}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = (await r.json()) as Metrics;
      setMetrics(data);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  const runSearch = async () => {
    const q = query.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }
    setSearchLoading(true);
    try {
      const r = await fetch(`/api/search?q=${encodeURIComponent(q)}&topK=8`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      setSearchResults((data.results ?? []) as SearchResult[]);
    } finally {
      setSearchLoading(false);
    }
  };

  const clearSearch = () => {
    setQuery("");
    setSearchResults([]);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range]);

  /* -------------------- KPI Logic -------------------- */

  const cards = useMemo(() => {
    const negHot = (metrics?.totals.negative_pct ?? 0) > 20;
    const urgHot = (metrics?.totals.high_urgency ?? 0) > 20;

    return [
      {
        key: "total",
        label: "Total Feedback",
        value: metrics?.totals.feedback_count,
        sub: "All sources",
        hot: false,
      },
      {
        key: "negative",
        label: "Negative Sentiment",
        value: metrics ? `${metrics.totals.negative_pct}%` : undefined,
        sub: "Risk signal",
        hot: negHot,
      },
      {
        key: "urgency",
        label: "High Urgency",
        value: metrics?.totals.high_urgency,
        sub: "Needs attention",
        hot: urgHot,
      },
      {
        key: "value",
        label: "Revenue / Retention Risk",
        value: metrics?.totals.high_value,
        sub: "High-value signal",
        hot: false,
      },
    ];
  }, [metrics]);

  const maxTheme = Math.max(
    1,
    ...(metrics?.top_themes?.map((t) => t.count) ?? [1])
  );

  /* -------------------- Render -------------------- */

  return (
    <div className="min-h-screen bg-gray-100">
      {/* ---------- Header ---------- */}
      <header className="bg-white shadow">
        <div className="mx-auto max-w-7xl px-6 py-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">
                Product Feedback Intelligence
              </h1>
              <p className="text-sm text-gray-500">
                Unified view of customer feedback across channels
              </p>
            </div>

            <div className="flex items-center gap-3">
              <div className="inline-flex rounded-lg bg-gray-100 p-1">
                {(["7d", "30d"] as const).map((r) => (
                  <button
                    key={r}
                    onClick={() => setRange(r)}
                    className={classNames(
                      "px-3 py-1.5 text-sm rounded-md transition",
                      r === range
                        ? "bg-white shadow text-gray-900"
                        : "text-gray-600 hover:text-gray-900"
                    )}
                  >
                    {r.toUpperCase()}
                  </button>
                ))}
              </div>

              <button
                onClick={load}
                className="rounded-lg bg-gray-900 px-3 py-2 text-sm text-white hover:bg-gray-800"
              >
                Refresh
              </button>
            </div>
          </div>

          {error && (
            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              Failed to load metrics: {error}
            </div>
          )}
        </div>
      </header>

      {/* ---------- Main ---------- */}
      <main className="mx-auto max-w-7xl px-6 py-6">
        {/* KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {loading && !metrics ? (
            <>
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </>
          ) : (
            cards.map((c) => (
              <div
                key={c.key}
                className={classNames(
                  "rounded-lg p-4 shadow border bg-white",
                  c.hot && "border-red-300 bg-red-50"
                )}
              >
                <p
                  className={classNames(
                    "text-sm",
                    c.hot ? "text-red-700" : "text-gray-500"
                  )}
                >
                  {c.label}
                </p>

                <div className="mt-2 flex items-baseline gap-2">
                  <p
                    className={classNames(
                      "text-2xl font-semibold",
                      c.hot ? "text-red-800" : "text-gray-900"
                    )}
                  >
                    {c.value ?? "—"}
                  </p>
                  {c.hot && (
                    <span className="inline-flex items-center rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
                      Attention
                    </span>
                  )}
                </div>

                <p
                  className={classNames(
                    "mt-1 text-xs",
                    c.hot ? "text-red-600" : "text-gray-400"
                  )}
                >
                  {c.sub}
                </p>
              </div>
            ))
          )}
        </div>

        {/* 🔍 Semantic Search */}
        <div className="mt-6 rounded-lg bg-white p-6 shadow">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">
                Semantic Search
              </h2>
              <p className="text-sm text-gray-500">
                Search feedback by meaning (Vectorize + Workers AI embeddings)
              </p>
            </div>

            <div className="flex w-full md:w-auto gap-2">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && runSearch()}
                placeholder="e.g., login broken after update"
                className="w-full md:w-96 rounded-lg border border-gray-200 px-3 py-2 text-sm"
              />
              <button
                onClick={runSearch}
                className="rounded-lg bg-gray-900 px-3 py-2 text-sm text-white hover:bg-gray-800"
              >
                {searchLoading ? "Searching…" : "Search"}
              </button>
              <button
                onClick={clearSearch}
                className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {searchResults.length === 0 && !searchLoading ? (
              <p className="text-sm text-gray-400">
                Try a query to find similar feedback items.
              </p>
            ) : (
              searchResults.map((r) => (
                <div key={r.id} className="rounded-lg border border-gray-100 p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-gray-900">
                      {r.feedback?.theme ?? r.metadata?.theme ?? "Untitled"}
                    </p>
                    <p className="text-xs text-gray-500">
                      score: {typeof r.score === "number" ? r.score.toFixed(3) : r.score}
                    </p>
                  </div>

                  <p className="mt-2 text-sm text-gray-700">
                    {r.feedback?.raw_text ?? "No text found for this item."}
                  </p>

                  <div className="mt-2 flex flex-wrap gap-2 text-xs text-gray-600">
                    <span className="rounded bg-gray-100 px-2 py-1">
                      {r.feedback?.source ?? r.metadata?.source ?? "source"}
                    </span>
                    <span className="rounded bg-gray-100 px-2 py-1">
                      {r.feedback?.sentiment ?? r.metadata?.sentiment ?? "sentiment"}
                    </span>
                    <span className="rounded bg-gray-100 px-2 py-1">
                      {r.feedback?.urgency ?? r.metadata?.urgency ?? "urgency"}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Themes */}
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 rounded-lg bg-white p-6 shadow">
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-semibold text-gray-900">
                Top Feedback Themes
              </h2>
              <span className="text-sm text-gray-500">
                Range: {metrics?.range ?? range}
              </span>
            </div>

            <div className="mt-4 space-y-3">
              {(metrics?.top_themes ?? []).map((t) => {
                const pct = Math.round((t.count / maxTheme) * 100);
                return (
                  <div key={t.theme} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-gray-800">
                        {t.theme}
                      </span>
                      <span className="text-sm text-gray-500">{t.count}</span>
                    </div>
                    <div className="h-2 w-full rounded bg-gray-100">
                      <div
                        className="h-2 rounded bg-gray-900"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sidebar */}
          <div className="rounded-lg bg-white p-6 shadow">
            <h2 className="text-lg font-semibold text-gray-900">Thresholds</h2>
            <p className="mt-2 text-sm text-gray-600">
              KPIs turn red when risk exceeds defined thresholds.
            </p>

            <ul className="mt-4 space-y-2 text-sm text-gray-700">
              <li>• Negative Sentiment &gt; 20%</li>
              <li>• High Urgency &gt; 20 items</li>
            </ul>
          </div>
        </div>
      </main>
    </div>
  );
}
