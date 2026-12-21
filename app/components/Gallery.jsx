"use client";

import { useEffect, useMemo, useState } from "react";
import { galleryExamples } from "../../lib/questions/gallery.js";
import QuestionVisual from "./question/index.jsx";

async function fetchCatalogue() {
  const r = await fetch("/api/questions");
  if (!r.ok) throw new Error("catalogue unavailable");
  return r.json();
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
      {revealed && q.source && <p className="notice">{q.type === "audio" ? "🎵" : "📷"} {q.source}</p>}
      {revealed && (
        <p className="notice">
          {picked === undefined ? "Réponse" : picked === q.answer ? "✅ Correct" : "❌ Faux"} — <b>{q.options[q.answer]}</b>
        </p>
      )}
    </div>
  );
}

export default function Gallery() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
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

  const examples = useMemo(() => {
    if (!data) return [];
    return galleryExamples(data.questions, data.types, { theme, level });
  }, [data, theme, level]);

  const themeName = (id) => data?.themes.find((t) => t.id === id)?.name ?? id;

  if (!data) return <main><p className="tagline">{error || "Chargement de la galerie…"}</p></main>;

  return (
    <main>
      <h1>🧪 Types de questions</h1>
      <p className="tagline">
        {data.types.length} types · un exemple par type · {data.questions.length} questions dans la banque. Clique sur une option pour tester la révélation.
      </p>

      <div className="card">
        <div className="chips">
          {data.types.map((t) => (
            <span key={t.id} className="chip">{t.label} · {t.count}</span>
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

      {examples.map((g) => (
        <section key={g.id}>
          <h2>{g.label}</h2>
          {g.example ? (
            <div className="gallery-grid">
              <QuestionCard
                key={g.example.idx}
                q={g.example}
                themeName={themeName(g.example.theme)}
                picked={picked[g.example.idx]}
                revealed={revealAll || picked[g.example.idx] !== undefined}
                onPick={(i) => setPicked((prev) => ({ ...prev, [g.example.idx]: i }))}
              />
            </div>
          ) : (
            <div className="card">
              <p className="tagline">Aucun exemple de ce type pour ces filtres.</p>
            </div>
          )}
        </section>
      ))}

      <p className="tagline" style={{ marginTop: 24 }}>
        <a href="/">← Retour à l'accueil</a> · les questions sont dans <b>questions/bank.json</b>, les types dans <b>lib/questions/types.js</b>,
        les visuels dans <b>app/components/question/</b>.
      </p>
    </main>
  );
}
