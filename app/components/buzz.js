// Tells the player to look at their phone: a vibration where the browser allows
// it (Android), and a flash of the screen everywhere, as iPhones have no
// vibration on the web.
export const YOUR_TURN = [300, 120, 300];
export const HURRY = [150, 80, 150, 80, 400];

export function buzz(pattern) {
  // Browsers refuse, and complain, until the page has been touched once.
  if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(pattern);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const flash = document.createElement("div");
  flash.className = "buzz-flash";
  flash.addEventListener("animationend", () => flash.remove());
  document.body.append(flash);
}
