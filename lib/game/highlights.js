import { THEMES } from "../questions/loader.js";

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const share = (list, test) => (list.length ? list.filter(test).length / list.length : 0);
const mean = (list) => (list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : null);
const seconds = (ms) => `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
const theme = (id) => {
  const found = THEMES.find((t) => t.id === id);
  return found ? `« ${found.name} »` : "ce thème";
};

function longestRun(list, test) {
  let best = 0;
  let current = 0;
  for (const item of list) {
    current = test(item) ? current + 1 : 0;
    best = Math.max(best, current);
  }
  return best;
}

function playerStats(name, rounds) {
  const played = rounds.filter((r) => r.results?.[name]).map((r) => ({ ...r, mine: r.results[name] }));
  const times = played.filter((r) => r.mine.ms != null).map((r) => r.mine.ms);
  const themes = [...new Set(played.map((r) => r.theme))].map((id) => {
    const asked = played.filter((r) => r.theme === id);
    return { id, asked: asked.length, correct: asked.filter((r) => r.mine.correct).length };
  });
  return {
    name,
    played,
    themes,
    asked: played.length,
    correct: played.filter((r) => r.mine.correct).length,
    averageMs: times.length ? Math.round(mean(times)) : null,
    streak: longestRun(played, (r) => r.mine.correct),
  };
}

function scoresAfter(names, rounds) {
  const totals = Object.fromEntries(names.map((name) => [name, 0]));
  for (const r of rounds) for (const name of names) totals[name] += r.results?.[name]?.gained ?? 0;
  return totals;
}

const best = (list, value) => list.reduce((top, item) => (top && value(top) >= value(item) ? top : item), null);

// Every award a player deserves, the most remarkable first (highest weight).
function awardsFor(p, { players, ranking, rounds, halfway, questionMs }) {
  const awards = [];
  const n = p.name;
  const add = (weight, icon, title, texts) => awards.push({ player: n, weight, icon, title, text: pick(texts) });
  const others = players.filter((o) => o.name !== n);
  const rank = ranking.find((r) => r.name === n)?.rank;
  const wrong = p.played.filter((r) => !r.mine.correct && r.mine.answered && !r.mine.passed);
  const right = p.played.filter((r) => r.mine.correct);

  const perfect = best(p.themes.filter((t) => t.asked >= 3 && t.correct === t.asked), (t) => t.asked);
  if (perfect) add(90 + perfect.asked, "🎓", "100 % dans une catégorie", [
    `${n} a tout bon en ${theme(perfect.id)} : ${perfect.correct} sur ${perfect.asked}. C'est plus un joueur, c'est une encyclopédie.`,
    `${perfect.correct}/${perfect.asked} en ${theme(perfect.id)}. ${n} avait clairement révisé dans les toilettes.`,
    `Sans-faute de ${n} en ${theme(perfect.id)}. On demande un contrôle antidopage.`,
  ]);
  const zero = best(p.themes.filter((t) => t.asked >= 3 && t.correct === 0), (t) => t.asked);
  if (zero) add(84 + zero.asked, "🕳️", "Le trou noir", [
    `0 sur ${zero.asked} en ${theme(zero.id)}. ${n} et cette catégorie ne se parlent plus.`,
    `${n} en ${theme(zero.id)} : ${zero.asked} questions, zéro bonne réponse. Même au hasard, on fait mieux.`,
  ]);

  const mine = p.played.filter((r) => r.owner === n);
  const mineRate = share(mine, (r) => r.mine.correct);
  const thief = best(others.map((o) => ({ name: o.name, rate: share(mine, (r) => r.results[o.name]?.correct) })), (o) => o.rate);
  if (mine.length >= 3 && thief && thief.rate - mineRate >= 0.3) add(82, "🏠", "Battu à domicile", [
    `${n} a choisi son thème… et ${thief.name} y a mieux répondu. Gênant.`,
    `C'était le thème de ${n}, mais c'est ${thief.name} qui a fait la loi. Il faudra changer les serrures.`,
  ]);

  const sprint = Math.max(3, Math.ceil(p.asked / 4));
  if (p.asked >= 8) {
    const before = share(p.played.slice(0, -sprint), (r) => r.mine.correct);
    const after = share(p.played.slice(-sprint), (r) => r.mine.correct);
    if (before >= 0.5 && before - after >= 0.4) add(95, "📉", "Effondrement dans le dernier sprint", [
      `${n} tournait à ${Math.round(before * 100)} %, puis ${Math.round(after * 100)} % sur les ${sprint} dernières questions. Plus de batterie.`,
      `Tout allait bien pour ${n}, jusqu'aux ${sprint} dernières questions. Une pensée pour sa famille.`,
    ]);
    if (after >= 0.75 && after - before >= 0.4) add(88, "🚀", "Réveil tardif", [
      `${n} a attendu les ${sprint} dernières questions pour allumer son cerveau : ${Math.round(after * 100)} % de réussite.`,
      `Le café a fait effet : ${n} finit à ${Math.round(after * 100)} % sur le dernier sprint. Dommage pour le début.`,
    ]);
  }

  if (halfway && others.length) {
    const halfRank = 1 + others.filter((o) => halfway[o.name] > halfway[n]).length;
    const led = others.every((o) => halfway[n] > halfway[o.name]);
    if (led && rank > 1) add(86, "🐢", "Parti trop vite", [
      `${n} menait à mi-parcours et finit à la place n° ${rank}. Le lièvre salue la tortue.`,
      `En tête à la moitié, n° ${rank} à l'arrivée. ${n} avait déjà commencé à fêter ça.`,
    ]);
    if (halfRank - rank >= 2 || (rank === 1 && halfRank === players.length && players.length > 1)) add(92, "🔥", "La remontada", [
      `De la place n° ${halfRank} à mi-parcours à la n° ${rank} : ${n} a sorti le grand jeu.`,
      `${n} était à la place n° ${halfRank} à la moitié. Ça cachait bien son jeu.`,
    ]);
  }

  if (p.streak >= 4) add(60 + p.streak * 2, "⚡", "Série en cours", [
    `${p.streak} bonnes réponses d'affilée pour ${n}. Quelqu'un a vérifié son téléphone ?`,
    `${n} a enchaîné ${p.streak} bonnes réponses. Inarrêtable, puis finalement arrêté.`,
  ]);
  const slump = longestRun(p.played, (r) => !r.mine.correct);
  if (slump >= 5) add(58 + slump * 2, "🧊", "La traversée du désert", [
    `${slump} questions de suite sans une bonne réponse. ${n} a tenu bon, c'est déjà ça.`,
    `${n} a visité ${slump} mauvaises réponses d'affilée. Un beau voyage.`,
  ]);

  const lost = -p.played.reduce((sum, r) => sum + Math.min(0, r.mine.gained), 0);
  if (lost >= 150) add(70 + lost / 50, "💀", "Donateur officiel", [
    `${n} a offert ${lost} points au mode Killer. Un reçu fiscal est disponible.`,
    `${lost} points partis en fumée. Le bouton « Je ne sais pas » existait pourtant, ${n}.`,
  ]);
  const passes = p.played.filter((r) => r.mine.passed).length;
  if (passes >= 3) add(66 + passes, "🤷", "Champion du « je ne sais pas »", [
    `${passes} fois « je ne sais pas ». ${n} a l'honnêteté des grands philosophes.`,
    `${n} n'a pas su ${passes} fois, et l'a assumé avec panache.`,
  ]);
  const silent = p.played.filter((r) => !r.mine.answered).length;
  if (silent >= 3) add(68 + silent, "👻", "Le fantôme", [
    `${silent} questions sans réponse. ${n} était là, ou pas ?`,
    `${n} a laissé passer ${silent} questions. Le frigo n'était pourtant pas si loin.`,
  ]);

  if (others.length >= 2) {
    const alone = right.filter((r) => others.every((o) => !r.results[o.name]?.correct)).length;
    if (alone >= 2) add(76 + alone, "🧠", "Seul contre tous", [
      `${alone} fois, ${n} était l'unique bonne réponse de la salle. Ça va les chevilles ?`,
      `${n} a sauvé l'honneur du groupe ${alone} fois. De rien.`,
    ]);
    const dunce = p.played.filter((r) => !r.mine.correct && others.every((o) => r.results[o.name]?.correct)).length;
    if (dunce >= 2) add(74 + dunce, "🫣", "Tout le monde savait", [
      `${dunce} fois, tout le monde avait la bonne réponse… sauf ${n}.`,
      `Il y avait ${dunce} questions évidentes pour la salle entière. ${n} a préféré l'originalité.`,
    ]);
  }

  const hurried = wrong.filter((r) => r.mine.ms < questionMs * 0.25).length;
  if (hurried >= 3) add(72 + hurried, "🔫", "Tire plus vite que son ombre", [
    `${hurried} mauvaises réponses en un éclair. ${n} vise vite, mais vise à côté.`,
    `${n} s'est trompé ${hurried} fois sans lire la question. Efficace.`,
  ]);
  const timed = players.filter((o) => o.averageMs != null && o.asked >= 3);
  if (timed.length >= 2 && p.averageMs != null) {
    if (p === best(timed, (o) => -o.averageMs)) add(50, "🏎️", "Le doigt le plus rapide", [
      `${seconds(p.averageMs)} en moyenne pour répondre. ${n} n'a pas de temps à perdre.`,
      `${n} dégaine en ${seconds(p.averageMs)}. Son écran demande une pause.`,
    ]);
    else if (p === best(timed, (o) => o.averageMs)) add(48, "🐌", "La force tranquille", [
      `${seconds(p.averageMs)} en moyenne. ${n} lit aussi les conditions générales.`,
      `${n} répond en ${seconds(p.averageMs)}. Le vin aussi a besoin de respirer.`,
    ]);
  }

  const heard = p.played.filter((r) => r.type === "audio" || r.type === "sound");
  const seen = p.played.filter((r) => ["image", "video", "map", "flag"].includes(r.type));
  if (heard.length >= 3) {
    const rate = share(heard, (r) => r.mine.correct);
    if (rate >= 0.8) add(64, "👂", "L'oreille absolue", [`${Math.round(rate * 100)} % sur les questions sonores. ${n} entend même les voisins penser.`]);
    if (rate <= 0.2) add(62, "🙉", "Rendez-vous chez l'ORL", [`${Math.round(rate * 100)} % sur les questions sonores. ${n}, tu nous reçois ?`]);
  }
  if (seen.length >= 4) {
    const rate = share(seen, (r) => r.mine.correct);
    if (rate >= 0.85) add(64, "👁️", "Œil de lynx", [`${Math.round(rate * 100)} % sur les images et les vidéos. Rien n'échappe à ${n}.`]);
    if (rate <= 0.2) add(62, "👓", "Pense à tes lunettes", [`${Math.round(rate * 100)} % sur les images et les vidéos. ${n} regardait sûrement ailleurs.`]);
  }

  const last = players.length > 1 && rank === Math.max(...ranking.map((r) => r.rank)) && rank > 1;
  if (last) add(20, "🥄", "La cuillère de bois", [
    `${n} ferme la marche, mais avec style.`,
    `Il en fallait bien un en bas du classement. Merci ${n}.`,
  ]);
  else add(10, "🙂", "Discret mais présent", [
    `${n} n'a battu aucun record, ni en bien ni en mal. C'est presque un exploit.`,
    `${p.correct} sur ${p.asked} : ${n} a joué la carte de la sobriété.`,
  ]);
  return awards.sort((a, b) => b.weight - a.weight);
}

// Tongue-in-cheek awards and a few figures for the end screen. Everybody gets
// at least one award, then the most remarkable ones fill the remaining places.
export function computeHighlights({ rounds, ranking, questionMs }) {
  if (!rounds.length) return { awards: [], stats: [] };
  const names = ranking.map((r) => r.name);
  const players = names.map((name) => playerStats(name, rounds)).filter((p) => p.asked);
  const halfway = rounds.length >= 6 ? scoresAfter(names, rounds.slice(0, Math.floor(rounds.length / 2))) : null;
  const all = players.map((p) => awardsFor(p, { players, ranking, rounds, halfway, questionMs }));

  // The first choice of each player, then the best of the rest, each title once.
  const kept = all.map((list) => list[0]).filter(Boolean);
  const given = new Set(kept.map((a) => a.title));
  const room = Math.max(0, Math.min(12, players.length * 3) - kept.length);
  const extra = all
    .flatMap((list) => list.slice(1))
    .filter((a) => a.weight >= 48)
    .sort((a, b) => b.weight - a.weight)
    .filter((a) => !given.has(a.title) && given.add(a.title))
    .slice(0, room);
  const awards = [...kept, ...extra].sort((a, b) => b.weight - a.weight);
  if (ranking.length > 1 && ranking[0].score !== ranking[1].score && ranking[0].score - ranking[1].score <= 30) {
    const [first, second] = ranking;
    awards.unshift({ player: second.name, icon: "📏", title: "À un cheveu", text: `${second.name} rate la victoire pour ${first.score - second.score} points. ${first.name} respire à nouveau.` });
  }
  return {
    awards: awards.map(({ player, icon, title, text }) => ({ player, icon, title, text })),
    stats: players.map(({ name, asked, correct, averageMs, streak }) => ({ name, asked, correct, averageMs, streak })),
  };
}
