import { Volume2 } from 'lucide-react';
import type { LearnVisual } from '../learn/learnCurriculum';

const NOTE_LETTERS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const WHITE_PCS = new Set([0, 2, 4, 5, 7, 9, 11]);

export function LearnVisualStage({
  visual,
  showLandmarkHighlight = false,
  onHearIt,
}: {
  visual: LearnVisual;
  showLandmarkHighlight?: boolean;
  onHearIt: () => void;
}) {
  if (visual.type === 'STAFF') {
    const bottomLineStep = visual.clef === 'TREBLE' ? 2 : -10;
    const topLineStep = bottomLineStep + 8;
    const bottomY = 104;
    const halfStep = 8.5;
    const yForStep = (step: number) => bottomY - (step - bottomLineStep) * halfStep;
    const noteY = yForStep(visual.stepFromC4);
    const anchorY = yForStep(visual.landmarkStep);
    const ledgerSteps: number[] = [];
    for (let s = bottomLineStep - 2; s >= visual.stepFromC4; s -= 2) ledgerSteps.push(s);
    for (let s = topLineStep + 2; s <= visual.stepFromC4; s += 2) ledgerSteps.push(s);
    const stemUp = visual.stepFromC4 < bottomLineStep + 4;

    return (
      <svg viewBox="0 0 320 140" width="100%" style={{ maxWidth: 380, maxHeight: showLandmarkHighlight ? 96 : 145 }}>
        {showLandmarkHighlight && (
          <>
            <rect x="24" y={anchorY - halfStep} width="272" height={halfStep * 2} rx="6" fill="var(--tertiary)" fillOpacity="0.22" />
            <line x1="24" x2="296" y1={anchorY} y2={anchorY} stroke="var(--tertiary)" strokeWidth="2.4" />
            <text x="116" y={anchorY + 18} fill="var(--tertiary)" fontSize="11" fontWeight="700" textAnchor="middle">
              {visual.landmarkLabel}
            </text>
          </>
        )}
        {[0, 1, 2, 3, 4].map((line) => (
          <line key={line} x1="24" x2="296" y1={bottomY - line * 17} y2={bottomY - line * 17} stroke="currentColor" strokeOpacity="0.68" strokeWidth="1.8" />
        ))}
        <text x="38" y={visual.clef === 'TREBLE' ? 92 : 76} fill="currentColor" fontSize={visual.clef === 'TREBLE' ? '58' : '46'} fontFamily="serif">
          {visual.clef === 'TREBLE' ? '𝄞' : '𝄢'}
        </text>
        {ledgerSteps.map((s) => (
          <line key={s} x1="160" x2="202" y1={yForStep(s)} y2={yForStep(s)} stroke="currentColor" strokeWidth="2" />
        ))}
        <ellipse
          cx="181"
          cy={noteY}
          rx="10.5"
          ry="7.8"
          fill={showLandmarkHighlight ? 'var(--primary)' : 'currentColor'}
          transform={`rotate(-18 181 ${noteY})`}
        />
        <line
          x1={stemUp ? 190 : 172}
          x2={stemUp ? 190 : 172}
          y1={noteY}
          y2={stemUp ? noteY - 40 : noteY + 40}
          stroke={showLandmarkHighlight ? 'var(--primary)' : 'currentColor'}
          strokeWidth="2.4"
        />
      </svg>
    );
  }

  if (visual.type === 'KEY_SIG') {
    if (visual.accidentalFocus) {
      return (
        <div style={{ height: 112, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 72, fontWeight: 700, color: 'var(--primary)', fontFamily: 'serif' }}>
          {visual.accidentalFocus}
        </div>
      );
    }
    const sharpYs = [36, 61, 28, 53, 78, 45, 70];
    const flatYs = [70, 45, 78, 53, 86, 61, 95];
    return (
      <svg viewBox="0 0 320 132" width="100%" style={{ maxWidth: 380 }}>
        {[0, 1, 2, 3, 4].map((line) => (
          <line key={line} x1="24" x2="296" y1={104 - line * 17} y2={104 - line * 17} stroke="currentColor" strokeOpacity="0.68" strokeWidth="1.8" />
        ))}
        <text x="36" y="92" fill="currentColor" fontSize="56" fontFamily="serif">𝄞</text>
        {Array.from({ length: visual.sharps }).map((_, i) => (
          <text key={`s${i}`} x={94 + i * 24} y={sharpYs[i] + 9} fill="var(--primary)" fontSize="28" fontWeight="700" fontFamily="serif">♯</text>
        ))}
        {Array.from({ length: visual.flats }).map((_, i) => (
          <text key={`f${i}`} x={94 + i * 24} y={flatYs[i] + 6} fill="var(--primary)" fontSize="29" fontWeight="700" fontFamily="serif">♭</text>
        ))}
        {visual.sharps === 0 && visual.flats === 0 && (
          <text x="175" y="74" fill="currentColor" fillOpacity="0.55" fontSize="14" textAnchor="middle">No sharps or flats</text>
        )}
      </svg>
    );
  }

  if (visual.type === 'RHYTHM') {
    return (
      <div style={{ height: 118, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
        <span style={{ fontSize: 64, lineHeight: 1, fontFamily: 'serif', color: 'var(--primary)' }}>{visual.glyph}</span>
      </div>
    );
  }

  if (visual.type === 'SYMBOL') {
    return (
      <div style={{ height: 112, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ fontSize: visual.glyph.length > 3 ? 34 : 62, fontStyle: 'italic', fontWeight: 700, fontFamily: 'serif', color: 'var(--primary)' }}>
          {visual.glyph}
        </span>
      </div>
    );
  }

  if (visual.type === 'INSTRUMENT_SKILL') {
    return (
      <div style={{ height: 108, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
        <button
          onClick={onHearIt}
          style={{
            width: 56,
            height: 56,
            borderRadius: 999,
            border: 'none',
            background: 'var(--primary-container)',
            color: 'var(--on-primary-container)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
          aria-label="Play audio"
        >
          <Volume2 size={26} />
        </button>
        <div style={{ fontWeight: 600, fontSize: 13 }}>{visual.subtitle} • {visual.badge}</div>
      </div>
    );
  }

  return (
    <div style={{ height: 128, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
      <button
        onClick={onHearIt}
        style={{
          width: 64,
          height: 64,
          borderRadius: 999,
          border: 'none',
          background: 'var(--primary-container)',
          color: 'var(--on-primary-container)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
        }}
        aria-label="Play audio"
      >
        <Volume2 size={30} />
      </button>
      <div style={{ fontWeight: 600, fontSize: 14 }}>{visual.kindLabel} • {visual.badgeText}</div>
      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{visual.hintSummary}</div>
    </div>
  );
}

export function InteractivePianoPad({
  selectedMidi,
  revealCorrectMidi,
  isWrong,
  disabled,
  onKeyTap,
}: {
  selectedMidi: number | null;
  revealCorrectMidi: number | null;
  isWrong: boolean;
  disabled: boolean;
  onKeyTap: (midi: number) => void;
}) {
  const startMidi = 48;
  const endMidi = 71;
  const whiteKeys: number[] = [];
  for (let m = startMidi; m <= endMidi; m++) if (WHITE_PCS.has(m % 12)) whiteKeys.push(m);
  const wPct = 100 / whiteKeys.length;

  return (
    <div style={{ position: 'relative', width: '100%', height: 132, borderRadius: 12, overflow: 'hidden', background: '#0F172A', userSelect: 'none' }}>
      <div style={{ display: 'flex', width: '100%', height: '100%' }}>
        {whiteKeys.map((midi) => {
          const fill = revealCorrectMidi === midi
            ? '#34D399'
            : selectedMidi === midi
              ? isWrong ? '#F87171' : '#34D399'
              : '#F8FAFC';
          return (
            <button
              key={midi}
              disabled={disabled}
              onClick={() => onKeyTap(midi)}
              style={{
                flex: 1,
                background: fill,
                border: '1px solid #475569',
                borderRadius: '0 0 4px 4px',
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'center',
                paddingBottom: 6,
                fontSize: 9,
                fontWeight: 700,
                color: '#0F172A',
                cursor: disabled ? 'default' : 'pointer',
              }}
            >
              {midi % 12 === 0 ? `C${Math.floor(midi / 12) - 1}` : ''}
            </button>
          );
        })}
      </div>
      {whiteKeys.map((midi, idx) => {
        const next = midi + 1;
        if (next > endMidi || WHITE_PCS.has(next % 12)) return null;
        const fill = revealCorrectMidi === next
          ? '#34D399'
          : selectedMidi === next
            ? isWrong ? '#F87171' : '#34D399'
            : '#0F172A';
        return (
          <button
            key={next}
            disabled={disabled}
            onClick={() => onKeyTap(next)}
            style={{
              position: 'absolute',
              top: 0,
              left: `${(idx + 1) * wPct - wPct * 0.31}%`,
              width: `${wPct * 0.62}%`,
              height: '58%',
              background: fill,
              border: '1px solid rgba(255,255,255,0.2)',
              borderRadius: '0 0 4px 4px',
              cursor: disabled ? 'default' : 'pointer',
            }}
            aria-label={NOTE_LETTERS[next % 12]}
          />
        );
      })}
    </div>
  );
}

export function InteractiveGuitarPad({
  selectedMidi,
  revealCorrectMidi,
  isWrong,
  disabled,
  onFretTap,
}: {
  selectedMidi: number | null;
  revealCorrectMidi: number | null;
  isWrong: boolean;
  disabled: boolean;
  onFretTap: (midi: number) => void;
}) {
  const strings = [
    { label: 'e', open: 64 },
    { label: 'B', open: 59 },
    { label: 'G', open: 55 },
    { label: 'D', open: 50 },
    { label: 'A', open: 45 },
    { label: 'E', open: 40 },
  ];
  const frets = [0, 1, 2, 3, 4, 5, 6, 7];
  const revealPc = revealCorrectMidi !== null ? revealCorrectMidi % 12 : null;

  return (
    <div style={{ background: '#1E1916', borderRadius: 12, padding: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '28px repeat(8, 1fr)', fontSize: 10, color: '#94A3B8', textAlign: 'center' }}>
        <span />
        {frets.map((f) => <span key={f}>{f === 0 ? 'O' : f}</span>)}
      </div>
      {strings.map((s) => (
        <div key={s.label} style={{ display: 'grid', gridTemplateColumns: '28px repeat(8, 1fr)', gap: 2, alignItems: 'center' }}>
          <span style={{ color: '#F8FAFC', fontSize: 11, fontWeight: 700, textAlign: 'center' }}>{s.label}</span>
          {frets.map((f) => {
            const midi = s.open + f;
            const pc = midi % 12;
            const isReveal = revealPc !== null && pc === revealPc;
            const isPicked = selectedMidi === midi;
            const bg = isReveal ? '#34D399' : isPicked ? (isWrong ? '#F87171' : '#34D399') : 'rgba(255,255,255,0.08)';
            return (
              <button
                key={f}
                disabled={disabled}
                onClick={() => onFretTap(midi)}
                style={{
                  height: 22,
                  borderRadius: 6,
                  border: f === 1 ? '1px solid #F8FAFC' : '1px solid rgba(203,213,225,0.2)',
                  background: bg,
                  color: isReveal || isPicked ? '#0B1220' : 'transparent',
                  fontSize: 9,
                  fontWeight: 700,
                  cursor: disabled ? 'default' : 'pointer',
                }}
              >
                {NOTE_LETTERS[pc]}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
