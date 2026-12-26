"use client";

import { useEffect, useState } from "react";
import { useEvents } from "./useEvents.js";
import AuthCard from "./AuthCard.jsx";
import Header from "./Header.jsx";
import Logo from "./Logo.jsx";
import Modal from "./Modal.jsx";
import ChipGroup from "./ChipGroup.jsx";
import { LEVELS, levelsLabel } from "../../lib/questions/types.js";
import { sortByElo } from "./Leaderboard.jsx";

const PHASES = {
  lobby: "Lobby",
  question: "Question",
  reveal: "Révélation",
  intro: "Début de manche",
  vote: "Vote",
  verdict: "Verdict",
  paused: "Pause",
};

const MODE_HELP = {
  classic: "Tout le monde répond à chaque question, le plus rapide marque le plus.",
  killer: "-50 points pour une erreur, 0 sans réponse.",
  weakest: "À partir de 3 joueurs. Chacun son tour, vous faites monter une cagnotte commune, puis le groupe vote pour éliminer quelqu’un. Une minute sans faute sur son téléphone, et l’éliminé revient.",
};

const LEVEL_OPTIONS = Object.entries(LEVELS).map(([id, { label }]) => [id, label]);

async function api(path, data) {
  const r = await fetch(path, {
    method: data ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Erreur ${r.status}`);
  return d;
}

export default function Home() {
  const [user, setUser] = useState(null);
  const [admin, setAdmin] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [numQ, setNumQ] = useState(10);
  const [qTimeout, setQTimeout] = useState(20);
  const [partyLevels, setPartyLevels] = useState(["medium"]);
  const [partyMode, setPartyMode] = useState("classic");
  const [teams, setTeams] = useState(0);
  const [roundMin, setRoundMin] = useState(3);
  const [rounds, setRounds] = useState(6);
  const [partyCode, setPartyCode] = useState(null);
  const [live, setLive] = useState([]);
  const [opponent, setOpponent] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestActive, setSuggestActive] = useState(0);
  const [duelNum, setDuelNum] = useState(10);
  const [duelLevels, setDuelLevels] = useState(["medium"]);
  const [incoming, setIncoming] = useState([]);
  const [activeDuels, setActiveDuels] = useState([]);
  const [sent, setSent] = useState([]);
  const [notice, setNotice] = useState("");
  const [board, setBoard] = useState([]);
  const [busy, setBusy] = useState("");
  const [modal, setModal] = useState(null);

  const run = async (key, action) => {
    if (busy) return;
    setBusy(key);
    setNotice("");
    try {
      await action();
    } catch (error) {
      setNotice(`❌ ${error.message || "Impossible de joindre le serveur"}`);
    } finally {
      setBusy("");
    }
  };

  const handleAuth = async (player) => {
    setUser(player.name);
    try {
      const d = await api("/api/me");
      setAdmin(Boolean(d.admin));
    } catch {
      setAdmin(false);
    }
  };

  useEffect(() => {
    api("/api/me")
      .then((d) => {
        setUser(d.player?.name ?? null);
        setAdmin(Boolean(d.admin));
      })
      .catch(() => {
        setUser(null);
        setAdmin(false);
      })
      .finally(() => setAuthLoading(false));
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const load = async () => {
      if (document.hidden) return;
      try {
        const [leaderboard, rooms, duels] = await Promise.all([
          api("/api/leaderboard"),
          api("/api/rooms"),
          api("/api/duel/challenges"),
        ]);
        if (cancelled) return;
        setBoard(sortByElo(leaderboard.players ?? []));
        setLive(rooms.rooms ?? []);
        setIncoming(duels.challenges ?? []);
        setActiveDuels(duels.active ?? []);
        setSent(duels.sent ?? []);
      } catch {}
    };
    load();
    const t = setInterval(load, 5000);
    document.addEventListener("visibilitychange", load);
    return () => {
      cancelled = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", load);
    };
  }, [user]);

  useEffect(() => {
    const q = opponent.trim();
    if (!user || !q) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      api(`/api/players?q=${encodeURIComponent(q)}`)
        .then((d) => {
          if (cancelled) return;
          setSuggestions(d.players ?? []);
          setSuggestActive(0);
        })
        .catch(() => {});
    }, 140);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [opponent, user]);

  useEvents({
    enabled: Boolean(user),
    onEvent: (ev) => {
      if (ev.type === "challenge") {
        setIncoming((current) => [
          ...current.filter((challenge) => challenge.from !== ev.from),
          { from: ev.from, config: ev.config, expiresAt: ev.expiresAt },
        ]);
      }
      if (ev.type === "challenge-withdrawn") {
        setIncoming((current) => current.filter((challenge) => challenge.from !== ev.from));
      }
      if (ev.type === "declined") {
        setSent((current) => current.filter((challenge) => challenge.to !== ev.by));
        setNotice(`${ev.by} a refusé le duel`);
      }
      if (ev.type === "duel-cancelled") setNotice(`${ev.by} a annulé le duel`);
      if (ev.type === "duel-start") window.location.href = `/play?code=${ev.code}`;
    },
  });

  const logout = () => run("logout", async () => {
    await api("/api/auth/logout", {});
    setUser(null);
    setAdmin(false);
    setIncoming([]);
    setActiveDuels([]);
    setSent([]);
    setBoard([]);
    setLive([]);
    setPartyCode(null);
    setModal(null);
  });

  const createParty = () => run("create-party", async () => {
    const d = await api("/api/party/create", {
      mode: partyMode === "weakest" ? "weakest" : "party",
      teams: Number(teams),
      roundMs: Number(roundMin) * 60_000,
      rounds: Number(rounds),
      numQuestions: Number(numQ),
      questionMs: Number(qTimeout) * 1000,
      levels: partyLevels,
      killer: partyMode === "killer",
    });
    setPartyCode(d.code);
  });

  const typed = opponent.trim().toLowerCase();
  const chosen = suggestions.find((p) => p.name.toLowerCase() === typed) ?? null;

  const chooseOpponent = (name) => {
    setOpponent(name);
    setSuggestOpen(false);
  };

  const challenge = () => run("challenge", async () => {
    if (!chosen) throw new Error("Choisis un joueur qui existe dans la liste");
    const config = { numQuestions: Number(duelNum), levels: duelLevels };
    await api("/api/duel/challenge", { to: chosen.name, ...config });
    setSent((current) => [...current.filter((item) => item.to !== chosen.name), { to: chosen.name, config }]);
    setNotice(`⚔️ Défi envoyé à ${chosen.name}`);
    setOpponent("");
    setModal(null);
  });

  const onOpponentKey = (ev) => {
    if (ev.key === "ArrowDown" && suggestions.length) {
      ev.preventDefault();
      setSuggestOpen(true);
      setSuggestActive((i) => (i + 1) % suggestions.length);
      return;
    }
    if (ev.key === "ArrowUp" && suggestions.length) {
      ev.preventDefault();
      setSuggestOpen(true);
      setSuggestActive((i) => (i - 1 + suggestions.length) % suggestions.length);
      return;
    }
    if (ev.key === "Escape") {
      setSuggestOpen(false);
      return;
    }
    if (ev.key === "Enter") {
      ev.preventDefault();
      if (suggestOpen && suggestions[suggestActive]) chooseOpponent(suggestions[suggestActive].name);
      else challenge();
    }
  };

  const respond = (challenge, accept) => run(`respond-${challenge.from}`, async () => {
    const d = await api("/api/duel/respond", { from: challenge.from, accept });
    setIncoming((current) => current.filter((item) => item.from !== challenge.from));
    if (accept && d.code) {
      window.location.href = `/play?code=${d.code}`;
      return;
    }
    if (!accept) setNotice("Défi refusé");
  });

  const withdraw = (challenge) => run(`withdraw-${challenge.to}`, async () => {
    await api("/api/duel/withdraw", { to: challenge.to });
    setSent((current) => current.filter((item) => item.to !== challenge.to));
    setNotice("Invitation annulée");
  });

  if (authLoading) return <main className="auth-page"><p className="center">Chargement…</p></main>;

  if (!user) {
    return (
      <main className="auth-page">
        <div className="hero">
          <Logo />
        </div>
        <p className="lead">Connecte-toi avec ton compte, ou crée-en un.</p>
        <AuthCard onAuth={handleAuth} />
        <p className="center"><a href="/gallery">🧪 Voir la galerie des questions</a></p>
      </main>
    );
  }

  const closeModal = () => {
    setModal(null);
    setNotice("");
    setSuggestOpen(false);
  };

  const myRank = board.findIndex((p) => p.name === user);
  const topRows = board.slice(0, 5).map((p, i) => ({ ...p, position: i + 1 }));
  if (myRank >= 5) topRows.push({ ...board[myRank], position: myRank + 1 });

  return (
    <main className="dashboard stack">
      <Header>
        <p className="who">
          <span className="wide-only">Connecté en tant que </span>
          <span className="narrow-only">Salut </span>
          <b>{user}</b>
          <span className="narrow-only"> !</span>
        </p>
        <button className="ghost small-button" onClick={logout} disabled={Boolean(busy)}>Se déconnecter</button>
      </Header>

      <div className="notice" role="status" aria-live="polite">{modal ? "" : notice}</div>

      <div className="columns">
        <section className="card">
          <h2>Parties en cours</h2>
          <button onClick={() => { setNotice(""); setModal("party"); }}>+ Créer une partie</button>
          <div className="room-list">
            {live.length === 0 && <p className="small">Aucune partie en cours.</p>}
            {live.map((r) => (
              <div key={r.code} className="room-item">
                <b className="room-name">🎁 {r.host}</b>
                <span className="meta">
                  {r.players} {r.players > 1 ? "joueurs" : "joueur"} · {PHASES[r.phase] ?? r.phase}
                  {r.phase !== "lobby" && r.mode !== "weakest" && ` · Q${Math.max(1, r.qIndex + 1)}/${r.numQuestions}`}
                  {r.mode === "weakest" ? ` · 🔗 Maillon faible${r.round ? `, manche ${r.round}` : ""}` : ""}
                  {r.killer ? " · Mode Killer" : ""}
                  {r.teams ? ` · ${r.teams} équipes` : ""}
                </span>
                <a className="button ghost" href={`/play?code=${r.code}`}>{r.phase === "lobby" ? "Ouvrir" : "Regarder"}</a>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <h2>Duels en cours</h2>
          <button className="pink" onClick={() => { setNotice(""); setModal("duel"); }}>⚔️ Défier un ami</button>
          <div className="room-list">
            {!activeDuels.length && !incoming.length && !sent.length && <p className="small">Aucun duel en cours.</p>}
            {activeDuels.map((duel) => (
              <div key={duel.code} className="room-item">
                <b className="room-name">{duel.players.filter((name) => name !== user).join(", ")}</b>
                <span className="meta">Duel · {PHASES[duel.phase] ?? duel.phase}</span>
                <a className="button ghost" href={`/play?code=${duel.code}`}>Reprendre</a>
              </div>
            ))}
          </div>
          {sent.map((challenge) => (
            <div key={challenge.to} className="room-item invite">
              <b className="room-name">{challenge.to} 📨</b>
              <span className="meta">
                invitation envoyée · {challenge.config?.numQuestions ?? 10} questions · Niveau : {levelsLabel(challenge.config?.levels ?? challenge.config?.level)}
              </span>
              <span className="actions">
                <button className="ghost" onClick={() => withdraw(challenge)} disabled={Boolean(busy)}>Annuler</button>
              </span>
            </div>
          ))}
          {incoming.map((challenge) => (
            <div key={challenge.from} className="room-item invite">
              <b className="room-name">{challenge.from} 👋</b>
              <span className="meta">
                te défie · {challenge.config?.numQuestions ?? 10} questions · Niveau : {levelsLabel(challenge.config?.levels ?? challenge.config?.level)}
              </span>
              <span className="actions">
                <button onClick={() => respond(challenge, true)} disabled={Boolean(busy)}>Accepter</button>
                <button className="ghost" onClick={() => respond(challenge, false)} disabled={Boolean(busy)}>Refuser</button>
              </span>
            </div>
          ))}
        </section>
      </div>

      <section className="card">
        <h2>Classement total</h2>
        <ol className="standings">
          {topRows.map((p) => (
            <li key={p.name} className={p.name === user ? "me" : ""}>
              <span className="standings-rank">{p.position}</span>
              <span className="standings-name">{p.name}{p.name === user ? " (toi)" : ""}</span>
              <span className="flex-spacer" />
              <span>{p.elo} PTS</span>
            </li>
          ))}
        </ol>
        {!board.length && <p className="small">Aucun joueur pour l'instant</p>}
        <a className="button ghost" href="/classement">Voir tout</a>
      </section>

      <footer className="footer-links">
        <a href="/gallery">🧪 Galerie</a>
        {admin && <a href="/logs">🧾 Logs admin</a>}
      </footer>

      {modal === "party" && (
        <Modal title="Créer une partie" onClose={closeModal}>
          {partyCode ? (
            <>
              <p className="center">Ta partie est prête</p>
              <a className="button" href={`/play?code=${partyCode}`}>🎮 Jouer sur ce téléphone</a>
              <a className="button pink" href={`/tv?code=${partyCode}`} target="_blank" rel="noreferrer">📺 Ouvrir l'écran TV</a>
              <p className="small">Sur les autres téléphones, scanne le QR code sur la TV ou ouvre « Parties en cours » sur leur page d’accueil. L’hôte doit aussi ouvrir la partie sur un téléphone pour répondre.</p>
              <button className="ghost" onClick={() => { setPartyCode(null); closeModal(); }}>Fermer</button>
            </>
          ) : (
            <>
              <ChipGroup
                legend="Mode de jeu"
                name="mode-de-jeu"
                value={partyMode}
                onChange={(mode) => {
                  setPartyMode(mode);
                  // Turn by turn, everybody waits for one player: keep it short.
                  setQTimeout(mode === "weakest" ? 15 : 20);
                }}
                options={[["classic", "Classique"], ["killer", "💀 Killer"], ["weakest", "🔗 Maillon faible"]]}
              />
              <p className="small">{MODE_HELP[partyMode]}</p>
              {partyMode === "weakest" ? (
                <>
                  <ChipGroup legend="Un vote toutes les" name="manche" value={roundMin} onChange={setRoundMin} options={[2, 3, 4, 5].map((n) => [n, `${n} min`])} />
                  <ChipGroup legend="Manches avant la finale (au maximum)" name="manches" value={rounds} onChange={setRounds} options={[3, 4, 6, 8, 10].map((n) => [n, n])} />
                </>
              ) : (
                <>
                  <ChipGroup legend="Équipes" name="equipes" value={teams} onChange={setTeams} options={[[0, "Chacun pour soi"], [2, "2 équipes"], [3, "3 équipes"], [4, "4 équipes"]]} />
                  {Number(teams) > 0 && <p className="small">Chacun répond pour son équipe, dont le score est la moyenne de ses joueurs. Une erreur coûte {partyMode === "killer" ? 50 : 25} points, « Je ne sais pas » n’en coûte aucun.</p>}
                  <ChipGroup legend="Nombre de questions" name="nb" value={numQ} onChange={setNumQ} options={[10, 20, 30, 40, 50].map((n) => [n, n])} />
                </>
              )}
              <ChipGroup legend="Temps par question" name="temps" value={qTimeout} onChange={setQTimeout} options={[10, 15, 20, 30, 45, 60].map((n) => [n, `${n} s`])} />
              <ChipGroup legend="Niveaux (plusieurs choix possibles)" name="niveau" multiple value={partyLevels} onChange={setPartyLevels} options={LEVEL_OPTIONS} />
              <p className="small">La partie apparaîtra automatiquement dans la liste des parties en cours.</p>
              <div className="notice" role="alert">{notice}</div>
              <button onClick={createParty} disabled={Boolean(busy)}>{busy === "create-party" ? "Création…" : "Créer la partie"}</button>
              <button className="ghost" onClick={closeModal}>Annuler</button>
            </>
          )}
        </Modal>
      )}

      {modal === "duel" && (
        <Modal title="Défier un ami" onClose={closeModal}>
          <label className="field" htmlFor="opponent">Ami à défier</label>
          <div className="combo">
            <input
              id="opponent"
              value={opponent}
              onChange={(e) => {
                setOpponent(e.target.value);
                setSuggestOpen(true);
              }}
              onFocus={() => setSuggestOpen(true)}
              onBlur={() => setSuggestOpen(false)}
              onKeyDown={onOpponentKey}
              placeholder="Pseudo de l'adversaire"
              maxLength={20}
              autoComplete="off"
              role="combobox"
              aria-expanded={suggestOpen && Boolean(typed)}
              aria-autocomplete="list"
              aria-controls="opponent-suggestions"
            />
            {suggestOpen && typed && (
              <ul className="combo-list" role="listbox" id="opponent-suggestions">
                {suggestions.map((p, i) => (
                  <li key={p.name} role="option" aria-selected={i === suggestActive}>
                    <button
                      type="button"
                      className={`combo-opt ${i === suggestActive ? "active" : ""}`}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        chooseOpponent(p.name);
                      }}
                      onMouseEnter={() => setSuggestActive(i)}
                    >
                      <span>{p.name}</span>
                      <span className="elo">{p.elo} PTS</span>
                    </button>
                  </li>
                ))}
                {!suggestions.length && <li className="combo-empty">Aucun compte avec ce pseudo</li>}
              </ul>
            )}
          </div>
          <ChipGroup legend="Nombre de questions" name="duel-nb" value={duelNum} onChange={setDuelNum} options={[4, 6, 10, 14, 20].map((n) => [n, n])} />
          <ChipGroup legend="Niveaux (plusieurs choix possibles)" name="duel-niveau" multiple value={duelLevels} onChange={setDuelLevels} options={LEVEL_OPTIONS} />
          <div className="notice" role="alert">{notice}</div>
          <button onClick={challenge} disabled={!chosen || Boolean(busy)}>Envoyer le défi</button>
          <button className="ghost" onClick={closeModal}>Annuler</button>
        </Modal>
      )}
    </main>
  );
}
