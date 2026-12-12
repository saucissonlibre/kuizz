"use client";

import { COUNTRY_PATHS } from "../../../lib/questions/countries.js";

export default function MapVisual({ visual }) {
  const d = COUNTRY_PATHS[visual];
  if (!d) return null;
  return (
    <svg viewBox="0 0 100 100" className="map-svg" role="img" aria-label="country silhouette">
      <path d={d} />
    </svg>
  );
}
