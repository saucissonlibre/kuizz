"use client";

import FlagVisual from "./FlagVisual.jsx";
import EmojiVisual from "./EmojiVisual.jsx";
import MapVisual from "./MapVisual.jsx";
import AudioVisual from "./AudioVisual.jsx";
import OddVisual from "./OddVisual.jsx";

const VISUALS = {
  flag: FlagVisual,
  emoji: EmojiVisual,
  map: MapVisual,
  audio: AudioVisual,
  odd: OddVisual,
};

export default function QuestionVisual({ type, visual, ...rest }) {
  const C = VISUALS[type];
  if (!C || !visual) return null;
  return <C visual={visual} {...rest} />;
}
