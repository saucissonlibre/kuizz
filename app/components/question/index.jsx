"use client";

import FlagVisual from "./FlagVisual.jsx";
import EmojiVisual from "./EmojiVisual.jsx";
import MapVisual from "./MapVisual.jsx";

const VISUALS = {
  flag: FlagVisual,
  emoji: EmojiVisual,
  map: MapVisual,
};

export default function QuestionVisual({ type, visual }) {
  const C = VISUALS[type];
  if (!C || !visual) return null;
  return <C visual={visual} />;
}
