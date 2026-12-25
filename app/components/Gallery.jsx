"use client";

import { useEffect, useMemo, useState } from "react";
import QuestionVisual from "./question/index.jsx";

const SOURCE_ICONS = { audio: "🎵", sound: "🎵", video: "🎬" };

async function fetchCatalogue() {
  const r = await fetch("/api/questions");
  if (!r.ok) throw new Error("catalogue unavailable");
  return r.json();
}

function QuestionCard({ q, themeName, picked, revealed, onPick }) {
  const freeText = q.freeText === true;
  const answer = q.answerText ?? q.options?.[q.answer];
  return (
    <div className="card gallery-card">
      <div className="chips">
        <span className="chip">{q.type}</span>
        <span className="chip">{themeName}</span>
        <span className="chip">#{q.idx + 1}</span>
      </div>
      <QuestionVisual type={q.type} visual={q.visual} />
      <div className="prompt">{q.prompt}</div>
      {freeText ? (
        <div className="free-answer">
          <p className="tagline">Dans une partie, le joueur tape le titre ou l’artiste ; les petites fautes sont tolérées.</p>
          {!revealed && <button className="ghost" onClick={() => onPick(q.answer)}>Révéler la réponse</button>}
        </div>
      ) : (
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
      )}
      {revealed && q.source && <p className="notice">{SOURCE_ICONS[q.type] ?? "📷"} {q.source}</p>}
      {revealed && (
        <p className="notice">
          {freeText || picked === undefined ? "Réponse" : picked === q.answer ? "✅ Correct" : "❌ Faux"} — <b>{answer}</b>
        </p>
      )}
    </div>
  );
}

export default function Gallery() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [type, setType] = useState("all");
  const [theme, setTheme] = useState("all");
  const [level, setLevel] = useState("all");
  const [revealAll, setRevealAll] = useState(false);
  const [picked, setPicked] = useState({});

  const load = async () => {
    try {
      const d = await fetchCatalogue();
      setError("");
      setData(d);
    } catch {
      setError("Impossible de charger la galerie");
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    if (!data) return [];
    return data.questions.filter(
      (q) =>
        (type === "all" || q.type === type) &&
        (theme === "all" || q.theme === theme) &&
        (level === "all" || q.level === level)
    );
  }, [data, type, theme, level]);

  const groups = useMemo(() => {
    if (!data) return [];
    return data.types.map((t) => ({ ...t, questions: filtered.filter((q) => q.type === t.id) }));
  }, [data, filtered]);

  const themeName = (id) => data?.themes.find((t) => t.id === id)?.name ?? id;

  if (!data) return <main><p className="tagline">{error || "Chargement de la galerie…"}</p></main>;

  return (
    <main>
      <h1>🧪 Galerie des questions</h1>
      <p className="tagline">
        {data.questions.length} questions · {data.types.length} types · {data.themes.length} thèmes · 3 niveaux, affichés avec les mêmes
        composants que le jeu. Clique sur une option ou révèle une réponse libre pour tester la révélation.
      </p>

      <div className="card">
        <div className="chips">
          <button className={`chip ${type === "all" ? "picked" : ""}`} onClick={() => setType("all")}>
            Tous les types · {data.questions.length}
          </button>
          {data.types.map((t) => (
            <button key={t.id} className={`chip ${type === t.id ? "picked" : ""}`} onClick={() => setType(t.id)}>
              {t.label} · {t.count}
            </button>
          ))}
        </div>
        <div className="row">
          <select value={theme} onChange={(e) => setTheme(e.target.value)}>
            <option value="all">Tous les thèmes</option>
            {data.themes.map((t) => (
              <option key={t.id} value={t.id}>{t.icon} {t.name}</option>
            ))}
          </select>
                    <select value={level} onChange={(e) => setLevel(e.target.value)}>
            <option value="all">Tous les niveaux</option>
            {data.levels.map((l) => (
              <option key={l.id} value={l.id}>{l.label} · {l.count}</option>
            ))}
          </select>
<button className={`chip ${revealAll ? "picked" : ""}`} onClick={() => setRevealAll(!revealAll)}>
            {revealAll ? "Masquer les réponses" : "Révéler toutes les réponses"}
          </button>
          <button
            className="chip"
            onClick={() => {
              setPicked({});
              setRevealAll(false);
            }}
          >
            Réinitialiser
          </button>
        </div>
      </div>

      {groups.map((g) => (
        <section key={g.id}>
          <h2>{g.label} · {g.questions.length}</h2>
          {g.questions.length === 0 && (
            <div className="card">
              <p className="tagline">
                {theme === "all" || level === "all" ? "Aucune question de ce type dans la banque pour l'instant." : "Aucune question pour ce thème, type et niveau."}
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
        <a href="/">← Retour à l'accueil</a> · les questions sont dans <b>questions/bank.json</b>, les types dans <b>lib/questions/types.js</b>,
        les visuels dans <b>app/components/question/</b>.
      </p>
    </main>
  );
}
