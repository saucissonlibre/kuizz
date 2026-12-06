import "./globals.css";

export const metadata = {
  title: "Kuizz",
  description: "Multiplayer trivia: party mode on the TV, 1v1 duels with Elo",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
