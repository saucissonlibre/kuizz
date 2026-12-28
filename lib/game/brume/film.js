// The rules, told on the TV before each game. The server only needs the length,
// so that every screen shows the same scene at the same time.
const SCENES = [
  ["vol", "Cette nuit, on a volé la lentille du phare ! Sans elle, plus un bateau ne peut rentrer."],
  ["roles", "Vous êtes les enquêteurs. Les suspects, eux, sont les six habitants de l’île. Aucun joueur n’est coupable."],
  ["coffre", "Trois cartes sont enfermées dans un coffre : le voleur, l’objet utilisé et la cachette. C’est ce qu’il faut deviner."],
  ["mains", "Les autres cartes sont distribuées. Si tu as une carte en main, elle n’est pas dans le coffre : tu peux la rayer."],
  ["des", "À ton tour, lance les dés et avance vers un lieu. Personne d’autre que toi ne déplace ton pion."],
  ["hypothese", "Une fois arrivé, propose un voleur et un objet. La cachette, c’est le lieu où tu te trouves."],
  ["montrer", "Les autres regardent leurs cartes, l’un après l’autre. Le premier qui a une de ces trois cartes te la montre, en secret. Raye-la !"],
  ["accuser", "Quand tu es sûr des trois cartes, accuse ! Juste, tu gagnes. Faux, tu arrêtes d’enquêter. Un seul essai !"],
];

// Long enough to be read aloud.
export const FILM = SCENES.map(([id, text]) => ({ id, text, ms: 1800 + text.length * 68 }));
export const FILM_MS = FILM.reduce((sum, scene) => sum + scene.ms, 0);

export function sceneAt(elapsed) {
  let start = 0;
  for (const [index, scene] of FILM.entries()) {
    if (elapsed < start + scene.ms) return { ...scene, index };
    start += scene.ms;
  }
  return { ...FILM.at(-1), index: FILM.length - 1 };
}
