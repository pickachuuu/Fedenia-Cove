export function RoomSkeleton() {
  return <div className="room-placeholder" aria-hidden="true">
    <div className="placeholder photo-placeholder" />
    <div className="room-gallery">
      <span className="placeholder" /><span className="placeholder" /><span className="placeholder" />
    </div>
  </div>;
}

export function ResultsSkeleton({ detail = false }) {
  if (detail) return <div className="room-choice row" aria-hidden="true">
    <span className="placeholder price-placeholder" />
    <span className="placeholder action-placeholder" />
  </div>;

  return <div className="layout" aria-hidden="true">
    <section>
      <h2>Rooms &amp; villas</h2>
      {[0, 1, 2].map(index => <article key={index}>
        <div className="room-media"><RoomSkeleton /></div>
        <div className="details placeholder-copy">
          <span className="placeholder title-placeholder" />
          <span className="placeholder" />
          <span className="placeholder price-placeholder" />
          <div className="row">
            <span className="placeholder price-placeholder" />
            <span className="placeholder action-placeholder" />
          </div>
        </div>
      </article>)}
    </section>
    <aside className="summary-skeleton">
      <div className="folio-cover"><h2>Your stay</h2></div>
      <div className="placeholder-copy summary-placeholder">
        <span className="placeholder" />
        <span className="placeholder price-placeholder" />
        <span className="placeholder title-placeholder" />
        <span className="placeholder" />
      </div>
    </aside>
  </div>;
}

export default function BookingSkeleton({ detail = false }) {
  const search = <div className="stay-search search-placeholder">
    <span className="placeholder" /><span className="placeholder" /><span className="placeholder" />
  </div>;
  return <div role="status">
    <span className="sr-only">Loading availability…</span>
    <a className="reload-booking" href="">Reload booking page</a>
    <div aria-hidden="true">
      {detail ? <div className="room-page">
        <RoomSkeleton />
        <div className="room-booking"><h2>Plan your stay</h2>{search}<ResultsSkeleton detail /></div>
      </div> : <>
        {search}
        <div className="notice"><span className="placeholder title-placeholder" /></div>
        <ResultsSkeleton />
      </>}
    </div>
  </div>;
}
