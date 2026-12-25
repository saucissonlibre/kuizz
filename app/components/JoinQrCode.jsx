import { useMemo } from "react";
import { qrCodeMatrix } from "../../lib/qr.js";

export default function JoinQrCode({ value }) {
  const matrix = useMemo(() => {
    try {
      return qrCodeMatrix(value);
    } catch {
      return null;
    }
  }, [value]);

  if (!matrix) return null;
  const quietZone = 4;
  const size = matrix.length + quietZone * 2;
  const path = matrix.flatMap((row, y) => row.map((dark, x) => dark ? `M${x} ${y}h1v1h-1z` : "")).join("");

  return (
    <svg
      className="join-qr"
      viewBox={`${-quietZone} ${-quietZone} ${size} ${size}`}
      role="img"
      aria-label="QR code pour rejoindre la salle"
      shapeRendering="crispEdges"
    >
      <rect x={-quietZone} y={-quietZone} width={size} height={size} fill="#fff" />
      <path d={path} fill="#150a33" />
    </svg>
  );
}
