import Home from "./components/Home.jsx";
import packageJson from "../package.json";

export default function Page() {
  return (
    <div className="home-page">
      <Home />
      <footer className="app-version">{`Version ${packageJson.version}`}</footer>
    </div>
  );
}
