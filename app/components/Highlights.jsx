"use client";

// The awards of the game. On a phone, the player's own come first.
export default function Highlights({ final, me = null }) {
  const stats = final.stats ?? [];
  const awards = [...(final.awards ?? [])].sort((a, b) => Number(b.player === me) - Number(a.player === me));
  if (!stats.length) return null;
  return (
    <>
      {awards.length > 0 && (
        <section className="stack">
          <h3 className="title-l center">🎭 Les trophées de la partie</h3>
          <ul className="awards">
            {awards.map((a, i) => (
              <li key={i} className={`card award ${a.player === me ? "mine" : ""}`} style={{ "--i": i }}>
                <span className="award-icon" aria-hidden="true">{a.icon}</span>
                <div>
                  <span className="pill">{a.player}</span>
                  <b className="award-title">{a.title}</b>
                  <p>{a.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="card">
        <h3>📊 Les chiffres</h3>
        <table className="stats-table">
          <thead>
            <tr><th scope="col">Joueur</th><th scope="col">Réussite</th><th scope="col">Temps moyen</th><th scope="col">Meilleure série</th></tr>
          </thead>
          <tbody>
            {stats.map((s) => (
              <tr key={s.name} className={s.name === me ? "me" : ""}>
                <th scope="row">{s.name}</th>
                <td>{Math.round((s.correct / s.asked) * 100)} % <span className="small">({s.correct}/{s.asked})</span></td>
                <td>{s.averageMs == null ? "–" : `${(s.averageMs / 1000).toFixed(1).replace(".", ",")} s`}</td>
                <td>{s.streak}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
