"use client";

import { useEffect, useMemo, useState } from "react";
import QuestionVisual from "./question/index.jsx";
import AuthCard from "./AuthCard.jsx";

async function fetchCatalogue() {
  const r = await fetch("/api/questions");
  if (r.status === 401) return { needsAuth: true };
  return { needsAuth: false, ...(await r.json()) };
}

function QuestionCard({ q, themeName, picked, revealed, onPick }) {
  return (
    <div className="card gallery-card">
      <div className="chips">
        <span className="chip">{q.type}</span>
        <span className="chip">{themeName}</span>
        <span className="chip">#{q.idx + 1}</span>
      </div>
      <QuestionVisual type={q.type} visual={q.visual} />
      <div className="prompt">{q.prompt}</div>
      <div className="opts">
        {q.options.map((opt, i) => {
          const state = revealed ? (i === q.answer ? "correct" : i === picked ? "wrong" : "dim") : "";
          return (
            <button key={i} className={`opt opt-${i % 4} ${state}`} disabled={revealed} onClick={() => onPick(i)}>
              {opt}
            </button>
          );
        })}
      </div>
      {revealed && q.source && <p className="notice">🎵 {q.source}</p>}
      {revealed && (
        <p className="notice">
          {picked === undefined ? "Answer" : picked === q.answer ? "✅ Correct" : "❌ Wrong"} — <b>{q.options[q.answer]}</b>
        </p>
      )}
    </div>
  );
}

export default function Gallery() {
  const [data, setData] = useState(null);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [error, setError] = useState("");
  const [type, setType] = useState("all");
  const [theme, setTheme] = useState("all");
  const [revealAll, setRevealAll] = useState(false);
  const [picked, setPicked] = useState({});

  const load = async () => {
    try {
      const d = await fetchCatalogue();
      if (d.needsAuth) {
        setNeedsAuth(true);
        return;
      }
      setNeedsAuth(false);
      setError("");
      setData(d);
    } catch {
      setError("Could not load the gallery");
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    if (!data) return [];
    return data.questions.filter(
      (q) => (type === "all" || q.type === type) && (theme === "all" || q.theme === theme)
    );
  }, [data, type, theme]);

  const groups = useMemo(() => {
    if (!data) return [];
    return data.types.map((t) => ({ ...t, questions: filtered.filter((q) => q.type === t.id) }));
  }, [data, filtered]);

  const themeName = (id) => data?.themes.find((t) => t.id === id)?.name ?? id;

  if (!data) {
    if (!needsAuth) return <main><p className="tagline">{error || "Loading gallery…"}</p></main>;
    return (
      <main>
        <h1>🧪 Question gallery</h1>
        <p className="tagline">The gallery shows the answer key, so it needs a signed-in account.</p>
        <div style={{ maxWidth: 460 }}>
          <AuthCard onAuth={() => load()} />
        </div>
      </main>
    );
  }

  return (
    <main>
      <h1>🧪 Question gallery</h1>
      <p className="tagline">
        {data.questions.length} questions · {data.types.length} types · {data.themes.length} themes, rendered with the same
        components as the game. Click an option to test the reveal.
      </p>

      <div className="card">
        <div className="chips">
          <button className={`chip ${type === "all" ? "picked" : ""}`} onClick={() => setType("all")}>
            All types · {data.questions.length}
          </button>
          {data.types.map((t) => (
            <button key={t.id} className={`chip ${type === t.id ? "picked" : ""}`} onClick={() => setType(t.id)}>
              {t.label} · {t.count}
            </button>
          ))}
        </div>
        <div className="row">
          <select value={theme} onChange={(e) => setTheme(e.target.value)}>
            <option value="all">All themes</option>
            {data.themes.map((t) => (
              <option key={t.id} value={t.id}>{t.icon} {t.name}</option>
            ))}
          </select>
          <button className={`chip ${revealAll ? "picked" : ""}`} onClick={() => setRevealAll(!revealAll)}>
            {revealAll ? "Hide answers" : "Reveal all answers"}
          </button>
          <button
            className="chip"
            onClick={() => {
              setPicked({});
              setRevealAll(false);
            }}
          >
            Reset picks
          </button>
        </div>
      </div>

      {groups.map((g) => (
        <section key={g.id}>
          <h2>{g.label} · {g.questions.length}</h2>
          {g.questions.length === 0 && (
            <div className="card">
              <p className="tagline">
                {theme === "all" ? "No question of this type in the bank yet." : "No question for this theme and type."}
              </p>
            </div>
          )}
          <div className="gallery-grid">
            {g.questions.map((q) => (
              <QuestionCard
                key={q.idx}
                q={q}
                themeName={themeName(q.theme)}
                picked={picked[q.idx]}
                revealed={revealAll || picked[q.idx] !== undefined}
                onPick={(i) => setPicked((prev) => ({ ...prev, [q.idx]: i }))}
              />
            ))}
          </div>
        </section>
      ))}

      <p className="tagline" style={{ marginTop: 24 }}>
        <a href="/">← Back home</a> · questions live in <b>questions/bank.json</b>, types in <b>lib/questions/types.js</b>,
        visuals in <b>app/components/question/</b>.
      </p>
    </main>
  );
}
