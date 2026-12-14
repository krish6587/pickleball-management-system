import { useState, useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { lazy, Suspense } from 'react';
const QRCodeSVG = lazy(() =>
  import('qrcode.react').then((m) => ({ default: m.QRCodeSVG })),
);
import { useAuth } from '../context/session';
export default function Board({ match, practice = false }) {
  const { id } = useParams(),
    { API_URL } = useAuth();
  const [live, set] = useState(),
    [error, fail] = useState(false),
    [copied, copy] = useState('');
  useEffect(() => {
    if (match) return;
    let stopped = false,
      busy = false;
    async function refresh() {
      if (document.hidden || busy) return;
      busy = true;
      try {
        const r = await fetch(API_URL + '/matches/' + id, {
          signal: AbortSignal.timeout(8000),
        });
        if (!r.ok) throw Error();
        const data = await r.json();
        if (!stopped) {
          set(data);
          fail(false);
        }
      } catch {
        if (!stopped) fail(true);
      } finally {
        busy = false;
      }
    }
    refresh();
    const timer = setInterval(refresh, 2500);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [API_URL, id, match]);
  const m = match || live;
  if (!m)
    return (
      <p className="ds">
        {error ? 'Score unavailable. Retrying…' : 'Loading score…'}
      </p>
    );
  const url = location.origin + '/matches/' + m._id;
  const game = m.games[m.currentGameIndex] || {};
  return (
    <article className="panel ds">
      <small>
        {practice ? 'DEMO · ' : ''}
        {m.category} / {m.stage} · {m.status}
      </small>
      <p>
        {m.courtNumber ? 'Court ' + m.courtNumber : 'Court TBD'} ·{' '}
        {m.scheduledTime
          ? new Date(m.scheduledTime).toLocaleString()
          : 'Time TBD'}
      </p>
      {['A', 'B'].map((k) => (
        <div
          key={k}
          className="row"
          style={{ justifyContent: 'space-between' }}
        >
          <div style={{ flex: 1 }}>
            <h3>{m['team' + k]?.name || 'TBD'}</h3>
            {m['team' + k]?.players?.join(' / ')}
          </div>
          <strong>{game['score' + k] || 0}</strong>
        </div>
      ))}
      <p>
        {m.games.map((g, i) =>
          g.scoreA || g.scoreB
            ? ' G' + (i + 1) + ' ' + g.scoreA + '–' + g.scoreB
            : '',
        )}{' '}
        {m.winner
          ? ' · ' + m.winner.name + ' won'
          : m.currentServerName
            ? ' · ' +
              m.currentServerName +
              ' serving from ' +
              m.serverSide +
              ' (#' +
              m.serverNumber +
              ')'
            : ''}
      </p>
      {error && <p role="alert">Offline · stale score</p>}
      {m.updatedAt && (
        <p>Updated {new Date(m.updatedAt).toLocaleTimeString()}</p>
      )}
      {!practice &&
        (match ? (
          <Link to={'/matches/' + m._id}>Scoreboard & QR ↗</Link>
        ) : (
          <>
            <div className="row">
              <button
                onClick={(e) =>
                  document.fullscreenElement
                    ? document.exitFullscreen()
                    : e.target.closest('article').requestFullscreen()
                }
              >
                Fullscreen
              </button>
              <button
                onClick={() =>
                  navigator.clipboard.writeText(url).then(
                    () => copy('Copied'),
                    () => copy(url),
                  )
                }
              >
                Copy link
              </button>
              {copied}
              <Link
                to={
                  '/tournaments/' +
                  m.tournamentId +
                  '?tab=Fixtures&category=' +
                  encodeURIComponent(m.category)
                }
              >
                All fixtures
              </Link>
            </div>
            <Suspense fallback="Loading QR…">
              <QRCodeSVG value={url} marginSize={3} size={146} />
            </Suspense>
          </>
        ))}
    </article>
  );
}
