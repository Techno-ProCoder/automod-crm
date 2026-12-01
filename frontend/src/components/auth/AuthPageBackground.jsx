import FloatingLines from "../home/FloatingLines.jsx";

export default function AuthPageBackground() {
  return (
    <>
      <div className="auth-page-bg" aria-hidden="true" />
      <div className="auth-page-grid" aria-hidden="true" />
      <div className="auth-floating-lines-bg" aria-hidden="true">
        <FloatingLines
          enabledWaves={["middle", "bottom"]}
          lineCount={6}
          lineDistance={8}
          bendRadius={8}
          bendStrength={-2}
          interactive={false}
          parallax={false}
          animationSpeed={0.85}
          maxPixelRatio={1}
          targetFps={30}
          gradientStart="#f28010"
          gradientMid="#c6582e"
          gradientEnd="#6a6a6a"
        />
      </div>
    </>
  );
}
