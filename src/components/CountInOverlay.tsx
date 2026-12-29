interface CountInOverlayProps {
  beatNumber: number;
}

export function CountInOverlay({ beatNumber }: CountInOverlayProps) {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        background: 'rgba(10, 14, 23, 0.56)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 30,
        backdropFilter: 'blur(4px)',
      }}
    >
      <div
        className="tabular-nums"
        style={{
          width: 96,
          height: 96,
          borderRadius: 999,
          background: 'var(--primary)',
          color: 'var(--on-primary)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 46,
          fontWeight: 700,
          fontFamily: 'var(--font-heading)',
          boxShadow: '0 0 36px rgba(96, 165, 250, 0.55)',
        }}
      >
        {beatNumber}
      </div>
      <div style={{ marginTop: 10, color: '#F8FAFC', fontSize: 13, fontWeight: 600 }}>
        Count-In
      </div>
    </div>
  );
}
