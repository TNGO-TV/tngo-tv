export function FrameFooter({ extra }: { extra?: React.ReactNode }) {
  return (
    <footer className="frameFoot">
      <p className="frameMotto">Built for Freedom. Built for Independence. Built for Shooters.</p>
      <p className="frameLegal">© 2026 TNGO TV · 18+</p>
      {extra}
    </footer>
  );
}
