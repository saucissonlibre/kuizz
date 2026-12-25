// In-game ranking: one row per player with the points won this question.
export default function Standings({ players, results, me, horizontal = false }) {
  return (
    <ol className={`standings ${horizontal ? "horizontal" : ""}`} aria-label="Classement">
      {players.map((p, index) => {
        const result = results?.[p.name];
        return (
          <li key={p.name} className={p.name === me ? "me" : ""}>
            <span className="standings-rank">{p.rank ?? index + 1}</span>
            <span className="standings-name">
              {p.name}
              {p.name === me ? " (toi)" : ""}
            </span>
            <span className="flex-spacer" />
            {result && result.gained !== 0 && (
              <span className="gain">{result.gained > 0 ? `+${result.gained}` : result.gained}</span>
            )}
            <span>{p.score}</span>
          </li>
        );
      })}
    </ol>
  );
}
