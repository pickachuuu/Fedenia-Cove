import type { ReactNode } from 'react';
import styles from './empty-state.module.css';

function Villa() {
  return (
    <>
      <path d="M52 44a22 22 0 0 1 44 0" fill="currentColor" />
      <path d="M60 39a16 16 0 0 1 10-11" stroke="white" />
      <path d="M52 44h44v46H52z" />
      <path d="M64 90V69a10 10 0 0 1 20 0v21" fill="#97c9fb" />
      <path d="M74 60v30m-5-12h1M96 57h23v33H96z" />
      <path d="M103 66h8v11h-8z" fill="currentColor" />
      <path d="M28 90V66q0-6 6-6h18v30z" />
      <path d="M36 69h8v10h-8z" fill="#97c9fb" />
    </>
  );
}

function Luggage({ departing = false }: { departing?: boolean }) {
  return (
    <>
      <path d="M47 85v6m40-6v6" strokeWidth="5" />
      <path d="M56 41V22q0-4 4-4h14q4 0 4 4v19" fill="none" />
      <rect x="36" y="36" width="62" height="51" rx="9" fill="#97c9fb" />
      <path d="M48 36v51m38-51v51M61 50v24m12-24v24" />
      <g transform="translate(106 57)">
        <circle r="22" />
        <path d={departing ? 'M-10 0h20M2-8l8 8-8 8' : 'M10 0h-20m8-8-8 8 8 8'}
          strokeWidth="4" fill="none" />
      </g>
      <path d="M81 24l7 10 11 2 4-11-11-4z" fill="#ffda8e" />
    </>
  );
}

const artwork = {
  activities: (
    <>
      <circle cx="45" cy="25" r="10" fill="#ffda8e" />
      <path d="M91 32a7 7 0 0 1 7-7 10 10 0 0 1 19 2 6 6 0 0 1 5 10H91a3 3 0 0 1 0-5Z" />
      <path d="M33 86v6m94-6v6" strokeWidth="5" />
      <rect x="18" y="80" width="124" height="6" rx="3" fill="#97c9fb" />
      <circle cx="47" cy="62" r="18" strokeWidth="4" />
      <circle cx="113" cy="62" r="18" strokeWidth="4" />
      <path d="M47 62 64 40l13 22ZM64 40h34L77 62Z" fill="#97c9fb" strokeWidth="3" />
      <path d="m64 40-5-10m54 32L94 30h11" fill="none" strokeWidth="3.5" />
      <path d="M52 29h15" strokeWidth="6" />
      <circle cx="77" cy="62" r="6" fill="#ffda8e" />
      <path d="m77 62 5 10h6" fill="none" />
    </>
  ),
  disconnected: (
    <>
      <path d="M51 74a19 19 0 0 1-1-38 27 27 0 0 1 52-3 21 21 0 1 1 7 41z" />
      <path d="M59 35q4-10 15-11" fill="none" stroke="#97c9fb" strokeWidth="4" />
      <path d="M80 34v10" strokeWidth="5" />
      <circle cx="80" cy="52" r="2.5" fill="currentColor" stroke="none" />
      <g transform="translate(80 74) rotate(-12)">
        <path d="M-57 0h21M36 0h21" strokeWidth="5" />
        <path d="M-18-5h10m-10 10h10" strokeWidth="4" />
        <path d="M-18-12h-9a12 12 0 0 0 0 24h9zM12-12h13a12 12 0 0 1 0 24H12z" fill="#97c9fb" />
        <rect x="-22" y="-14" width="7" height="28" rx="3" />
        <rect x="10" y="-14" width="7" height="28" rx="3" />
        <path d="M2-13l-6 12h5l-3 13L6-3H1z" fill="#ffda8e" strokeWidth="1.5" />
      </g>
    </>
  ),
  arrivals: <Luggage />,
  departures: <Luggage departing />,
  rooms: (
    <>
      <Villa />
      <g transform="translate(132 57) rotate(42)">
        <path d="M-5 10a13 13 0 1 1 10 0v32H-7v-7h5v-6h-5v-6h2z" fill="#ffda8e" />
        <circle cy="-5" r="4" />
      </g>
    </>
  ),
  requests: (
    <>
      <rect x="28" y="34" width="88" height="55" rx="7" />
      <path d="m30 86 33-28h18l33 28" fill="#edf6ff" />
      <path d="M29 40 66 66q6 4 12 0l37-26" fill="#d2e7fc" />
      <path d="M85 17h38q9 0 9 9v17q0 9-9 9h-18L90 63V52h-5q-9 0-9-9V26q0-9 9-9Z" fill="#97c9fb" />
      <path d="M91 35h.1m13 0h.1m13 0h.1" strokeWidth="5" />
    </>
  ),
  calendar: (
    <>
      <rect x="25" y="22" width="83" height="66" rx="8" />
      <path d="M25 42V30q0-8 8-8h67q8 0 8 8v12z" fill="#97c9fb" />
      <path d="M44 15v14m45-14v14" strokeWidth="5" />
      <path d="M40 55h5m13 0h5m13 0h5M40 71h5m13 0h5" stroke="#a4c8ed" strokeWidth="7" />
      <path d="m54 54 5 5 9-11" fill="none" strokeWidth="3" />
      <g transform="translate(55 23) scale(.76)"><Villa /></g>
    </>
  ),
  team: (
    <>
      {[48, 112, 80].map((x, i) => (
        <g key={x} transform={`translate(${x} ${i === 2 ? 39 : 46}) scale(${i === 2 ? 1.14 : 0.86})`}>
          {i === 0 ? (
            <path d="M-15 7v-9q0-9 9-10l-2-4q13 5 17 3 7 3 6 11v9z" fill="currentColor" />
          ) : (
            <path d="M-17 4a17 17 0 0 1 34 0v18h-34z" fill="currentColor" />
          )}
          <path d="M-24 44v-6a24 21 0 0 1 48 0v6z" fill={i === 2 ? 'white' : '#97c9fb'} />
          <path d="m-10 19 10 10 10-10M0 29v14m9-12h6" />
          {i === 0 ? (
            <>
              <path d="M-14 2l5-6q9 4 18 1l5 5v6a14 14 0 0 1-28 0z" fill="#ffe0b8" />
              <path d="M-14 5q5 12 14 12T14 5v4a14 14 0 0 1-28 0z" fill="currentColor" stroke="none" />
            </>
          ) : (
            <path d="M-14 3q9 0 14-9 6 9 14 9v4a14 14 0 0 1-28 0z" fill={i === 1 ? '#ecb58c' : '#ffe0b8'} />
          )}
          <path d="M-5 6v1M5 6v1m-8 6q3 3 6 0" fill="none" />
        </g>
      ))}
    </>
  ),
  desk: (
    <>
      <path d="M44 67V30h34v37" />
      <path d="M51 39h20m-20 8h13" stroke="#97c9fb" />
      <path d="M98 44v-8m-6 0h12" strokeWidth="4" />
      <path d="M74 66a24 22 0 0 1 48 0z" fill="#ffda8e" />
      <path d="M82 59q2-6 9-8" stroke="white" strokeWidth="3" />
      <path d="M32 72h96v18H32z" fill="#97c9fb" />
      <rect x="24" y="65" width="112" height="9" rx="4" />
      <path d="M120 39l7-7m-1 14 9-2" />
    </>
  ),
  bell: (
    <g transform="rotate(12 80 55)">
      <circle cx="80" cy="27" r="6" fill="#ffda8e" />
      <circle cx="80" cy="76" r="10" fill="#ffda8e" />
      <path d="M48 76q10-10 10-26a22 22 0 0 1 44 0q0 16 10 26z" />
      <path d="M66 51q0-11 10-14" stroke="#97c9fb" strokeWidth="4" />
      <rect x="46" y="70" width="68" height="8" rx="4" fill="#97c9fb" />
    </g>
  ),
};

export function EmptyState({ scene, title, description, children }: {
  scene: keyof typeof artwork;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className={styles.empty} data-scene={scene}>
      <svg aria-hidden="true" viewBox="0 0 160 106" className={styles.art} fill="white"
        stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <ellipse cx="80" cy="57" rx="66" ry="43" fill="#edf6ff" stroke="none" />
        <ellipse cx="80" cy="91" rx="58" ry="5" fill="#d2e7fc" stroke="none" />
        <path d="M21 34v10m-5-5h10m105-25v12m-6-6h12" stroke="#79ade6" />
        <circle cx="113" cy="16" r="4" fill="#ffda8e" stroke="none" />
        {artwork[scene]}
      </svg>
      <div role={scene === 'disconnected' ? 'alert' : 'status'}>
        <strong>{title}</strong>
        <p>{description}</p>
      </div>
      {children}
    </div>
  );
}
