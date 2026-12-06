import { Suspense } from "react";
import TvScreen from "../components/TvScreen.jsx";

export default function Page() {
  return (
    <Suspense fallback={<main className="tv"><h1>Kuizz</h1><p>Loading…</p></main>}>
      <TvScreen />
    </Suspense>
  );
}
