// Adapted from the Operations calendar scene.
export function NoAvailability({ all, day, space, multipleHours, started, children }: {
  all?: boolean;
  day: boolean;
  started: boolean;
  children?: React.ReactNode;
  space: boolean;
  multipleHours: boolean;
}) {
  function changeDates() {
    const trigger = document.querySelector<HTMLButtonElement>(
      '.stay-search .date-range-picker__trigger, .stay-search .visit-trigger'
    );
    trigger?.focus();
    trigger?.click();
  }

  return <div className="no-availability">
    <svg aria-hidden="true" viewBox="0 0 160 106" fill="white" stroke="currentColor"
      strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <ellipse cx="80" cy="57" rx="66" ry="43" fill="#edf6ff" stroke="none" />
      <ellipse cx="80" cy="91" rx="58" ry="5" fill="#d2e7fc" stroke="none" />
      <path d="M15 42v10m-5-5h10m125 5v10m-5-5h10" stroke="#79ade6" />
      <circle cx="121" cy="26" r="12" fill="#ffda8e" stroke="none" />
      <rect x="25" y="22" width="83" height="66" rx="8" />
      <path d="M25 42V30q0-8 8-8h67q8 0 8 8v12z" fill="#97c9fb" />
      <path d="M44 15v14m45-14v14" strokeWidth="5" />
      <path d="M40 55h5m13 0h5m13 0h5M40 71h5m13 0h5" stroke="#a4c8ed" strokeWidth="7" />
      <g transform="translate(55 23) scale(.76)">
        <path d="M52 44a22 22 0 0 1 44 0" fill="currentColor" />
        <path d="M60 39a16 16 0 0 1 10-11" stroke="white" />
        <path d="M52 44h44v46H52z" />
        <path d="M64 90V69a10 10 0 0 1 20 0v21" fill="#97c9fb" />
        <path d="M74 60v30m-5-12h1M96 57h23v33H96z" />
        <path d="M103 66h8v11h-8z" fill="currentColor" />
        <path d="M28 90V66q0-6 6-6h18v30z" />
        <path d="M36 69h8v10h-8z" fill="#97c9fb" />
      </g>
    </svg>
    <h2>{started ? 'Online booking has closed for these hours' : space ? 'This space is unavailable' : all ? 'No stays or day visits available' : day ? 'No day visits available' : 'No overnight stays available'}</h2>
    <p>{started ? <><a href="/contact">Contact the resort</a> for walk-in availability or choose another date.</> : multipleHours ? 'Try different visit hours or choose another date.'
      : day ? 'Choose another date to check for day visits.'
      : 'Try different dates to see what’s available.'}</p>
    <button type="button" className="room-action" onClick={changeDates}>{day ? 'Change date' : 'Change dates'}</button>
    {children}
    {space && <a href="/book/">View other stays →</a>}
  </div>;
}
