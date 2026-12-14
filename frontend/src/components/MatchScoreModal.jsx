import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/session';
import { result, rally } from '../rules';
export default function MatchScoreModal({
  match,
  tournament: t,
  onClose,
  onSubmit,
  practice,
}) {
  const { API_URL, token } = useAuth();
  const dialog = useRef(),
    pending = useRef(false);
  const [m, set] = useState(match),
    [busy, wait] = useState(false),
    [message, say] = useState(''),
    [stale, lock] = useState(false),
    [manual, edit] = useState(null);
  const [seconds, tick] = useState(0),
    [running, run] = useState(false);
  useEffect(() => {
    if (running) {
      const timer = setInterval(() => tick((x) => x + 1), 1000);
      return () => clearInterval(timer);
    }
  }, [running]);
  const [history, push] = useState([]);
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  const games = manual || m.games;
  let state, problem;
  try {
    state = result(games, t);
  } catch (e) {
    problem = e.message;
  }
  async function act(action, side) {
    if (pending.current) return;
    if (
      action === 'score' &&
      !confirm('Finalize this result? Scores will lock.')
    )
      return;
    pending.current = true;
    wait(true);
    say('');
    try {
      if (practice) {
        if (action === 'score') {
          onSubmit({
            ...m,
            currentGameIndex: state.index,
            games: state.played,
            status: 'Completed',
            winner: m['team' + state.winner],
          });
          onClose();
        } else if (action === 'undo-point') {
          set(history.at(-1));
          push(history.slice(0, -1));
        } else {
          push([...history, m]);
          set({ ...m, ...rally(m, t, side) });
        }
        return;
      }
      const reload = action === 'reload';
      const res = await fetch(
        API_URL + '/matches/' + m._id + (reload ? '' : '/' + action),
        {
          signal: AbortSignal.timeout(12000),
          method: reload ? 'GET' : 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
          },
          body: reload
            ? undefined
            : JSON.stringify({
                __v: m.__v,
                side,
                games: action === 'score' ? state.played : undefined,
              }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        lock(res.status === 409 || res.status >= 500);
        say(data.message);
        return;
      }
      if (
        action === 'score' ||
        data.status === 'Completed' ||
        action === 'dispute'
      ) {
        onSubmit();
        onClose();
        return;
      }
      set(data);
      edit(null);
      lock(false);
      say('Saved');
    } catch {
      say('Connection lost. Last confirmed score may be stale.');
      lock(true);
    } finally {
      pending.current = false;
      wait(false);
    }
  }
  const game = m.games[m.currentGameIndex] || {};
  return (
    <dialog
      className="ds"
      ref={dialog}
      aria-label="Score match"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="row">
        <small>
          {practice ? 'DEMO · ' : ''}
          {m.category}
        </small>
        <button disabled={busy} onClick={onClose}>
          Close
        </button>
      </div>
      <h2>
        Game {m.currentGameIndex + 1} · Best of {t.numberOfSets}
      </h2>
      <p>
        To {t.winningPoints} · Lead by {t.minimumLead} ·{' '}
        {t.rallyScoring ? 'Rally' : 'Side-out'} scoring
      </p>
      <p>
        {m.currentServerName
          ? m.currentServerName +
            ' (' +
            m.serverSide +
            ', #' +
            m.serverNumber +
            ') serves to ' +
            m.currentReceiverName
          : 'Team A serves first'}
      </p>
      <div role="status">
        {busy ? 'Saving…' : problem || message || 'Ready'}{' '}
        {stale && <button onClick={() => act('reload')}>Reload</button>}
      </div>
      <details>
        <summary>Court timer & timeouts</summary>
        <button onClick={() => run(!running)}>
          {running ? 'Pause' : 'Start'} · {seconds}s
        </button>
        <button
          onClick={() => {
            run(false);
            tick(0);
          }}
        >
          Reset timer
        </button>
        {['A', 'B'].map((k) => (
          <p key={k + m.currentGameIndex}>
            {k}{' '}
            {[1, 2].map((n) => (
              <label key={n}>
                <input type="checkbox" /> Time out {n}{' '}
              </label>
            ))}
          </p>
        ))}
      </details>
      <fieldset disabled={busy || stale} style={{ border: 0, minWidth: 0 }}>
        <div className="points">
          {['A', 'B'].map((k) => (
            <button
              key={k}
              disabled={!!manual || !!state?.winner}
              onClick={() => act('save-point', k)}
            >
              {m['team' + k].name}
              <strong>{game['score' + k] || 0}</strong>Won rally
            </button>
          ))}
        </div>
        <p>
          {games.map((g, i) =>
            g.scoreA || g.scoreB
              ? ' G' + (i + 1) + ' ' + g.scoreA + '–' + g.scoreB
              : '',
          )}
        </p>
        <div className="row">
          <button
            disabled={!!manual || (practice && !history.length)}
            onClick={() => act('undo-point')}
          >
            Undo
          </button>
          <button
            onClick={() =>
              edit(
                manual
                  ? null
                  : Array.from(
                      { length: t.numberOfSets },
                      (_, i) => m.games[i] || { scoreA: 0, scoreB: 0 },
                    ),
              )
            }
          >
            {manual ? 'Cancel manual' : 'Manual score'}
          </button>
          {!practice && <button onClick={() => act('dispute')}>Dispute</button>}
        </div>
        {manual?.map((g, i) => (
          <div className="points" key={i}>
            {['A', 'B'].map((k) => (
              <label key={k}>
                Game {i + 1} · {k}
                <input
                  type="number"
                  min="0"
                  value={g['score' + k]}
                  onChange={(e) =>
                    edit(
                      manual.map((x, j) =>
                        j === i
                          ? {
                              ...x,
                              ['score' + k]:
                                e.target.value === ''
                                  ? ''
                                  : Number(e.target.value),
                            }
                          : x,
                      ),
                    )
                  }
                />
              </label>
            ))}
          </div>
        ))}
        <p>
          {state?.winner
            ? 'Winner · ' + m['team' + state.winner].name
            : 'Match unfinished'}
        </p>
        <button
          className="action"
          disabled={!state?.winner}
          onClick={() => act('score')}
        >
          Finalize result
        </button>
      </fieldset>
    </dialog>
  );
}
