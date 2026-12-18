"use client";

export default function OddVisual({ visual }) {
  return (
    <div className="odd-visual">
      <div className="visual" role="img" aria-label="Jeu de l'intrus">{visual}</div>
      <p className="odd-hint">Trois choix ont un point commun. Trouve l'intrus.</p>
    </div>
  );
}
