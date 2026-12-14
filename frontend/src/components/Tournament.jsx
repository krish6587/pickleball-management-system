import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/session';
const date = (value) =>
  new Date(value).toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' });
export default function Tournament() {
  const [today] = useState(() => date(Date.now()));
  const { API_URL } = useAuth();
  const [params, set] = useSearchParams(),
    q = params.get('q') || '',
    filter = params.get('filter') || 'All';
  const [events, load] = useState(),
    [attempt, retry] = useState(0),
    [slow, delay] = useState(false);
  useEffect(() => {
    const ctl = new AbortController();
    const timer = setTimeout(() => delay(true), 3000);
    fetch(API_URL + '/tournaments', {
      signal: AbortSignal.any([ctl.signal, AbortSignal.timeout(15000)]),
    })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((data) => {
        if (!ctl.signal.aborted) load(Array.isArray(data) ? data : null);
      })
      .catch(() => {
        if (!ctl.signal.aborted) load(null);
      });
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [API_URL, attempt]);
  const visible = events?.filter(
    (t) =>
      (t.name + ' ' + (t.location || ''))
        .toLowerCase()
        .includes(q.toLowerCase()) &&
      (filter === 'All' ||
        (filter === 'Live now'
          ? t.liveCount > 0
          : filter === 'Upcoming'
            ? t.status === 'Setup' &&
              !t.liveCount &&
              t.startDate &&
              date(t.startDate) >= today
            : t.status === 'Completed')),
  );
  return (
    <section className="ds directory">
      <h2>Tournaments</h2>
      <div className="row">
        <input
          aria-label="Search tournaments"
          placeholder="Event or venue"
          value={q}
          onChange={(e) =>
            set({ q: e.target.value, filter }, { replace: true })
          }
        />
        {['All', 'Live now', 'Upcoming', 'Completed'].map((v) => (
          <button
            key={v}
            aria-pressed={filter === v}
            onClick={() => set({ q, filter: v })}
          >
            {v}
          </button>
        ))}
      </div>
      <div role="status">
        {events === undefined ? (
          slow ? (
            'Waking up the tournament server…'
          ) : (
            'Loading tournaments…'
          )
        ) : events === null ? (
          <>
            Unable to load tournaments.{' '}
            <button
              onClick={() => {
                load(undefined);
                delay(false);
                retry(attempt + 1);
              }}
            >
              Retry
            </button>
          </>
        ) : !events.length ? (
          'No tournaments published yet.'
        ) : !visible.length ? (
          <>
            No matches found.{' '}
            <button onClick={() => set({})}>Clear filters</button>
          </>
        ) : null}
      </div>
      <div className="cards">
        {visible?.map((t) => {
          const url = '/tournaments/' + t._id;
          return (
            <article className="panel" key={url}>
              <small>
                {t.status} ·{' '}
                {t.liveCount ? t.liveCount + ' live now' : 'No live matches'}
              </small>
              <h3>{t.name}</h3>
              <p>
                {t.location} ·{' '}
                {t.startDate ? date(t.startDate) + ' IST' : 'Date TBD'}
              </p>
              <p>
                Registration{' '}
                {t.status === 'Setup' && t.openCategories?.length
                  ? 'open for selected categories'
                  : 'closed'}
              </p>
              <div className="row">
                <Link to={url}>View details</Link>
                <Link to={url + '?tab=Fixtures'}>View Fixtures</Link>
                <Link to={url + '?tab=Brackets'}>View Bracket</Link>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
