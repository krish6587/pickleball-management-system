import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/session';
export default function Entries({ t, owner, refresh, groups, setGroups }) {
  const { user, token, API_URL } = useAuth();
  const [msg, say] = useState(''),
    [busy, wait] = useState(false);
  async function send(category, action, extra = {}) {
    wait(true);
    try {
      const r = await fetch(API_URL + '/tournaments/' + t._id + '/entries', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ category, action, ...extra }),
      });
      say(r.ok ? 'Saved' : (await r.json()).message);
      await refresh();
    } catch {
      say('Unable to save. Check connection.');
    } finally {
      wait(false);
    }
  }
  function place(e) {
    const next = structuredClone(groups);
    const slots = next
      .find((x) => x.category === e.category)
      .groups.flatMap((g) => g.teams);
    if (
      slots.some((s) =>
        e.players.some((p) => s.name === p || s.players.includes(p)),
      )
    )
      return say('Already in setup');
    const singles = /singles/i.test(e.category);
    const slot = slots.find((s) =>
      singles ? !s.name : !s.players.some(Boolean),
    );
    if (!slot) return say('Clear a slot first');
    if (singles || !slot.name || /^Group . Team \d+$/.test(slot.name))
      slot.name = singles ? e.players[0] : e.name;
    slot.players = [...e.players];
    setGroups(next);
    say('Placed in setup');
  }
  return (
    <section className="ds">
      <h2>Registration</h2>
      <div role="status">{msg}</div>
      {t.categories.map((category) => {
        const open = t.openCategories?.includes(category),
          entries = t.entries?.filter((e) => e.category === category) || [],
          single = /singles/i.test(category);
        const cfg =
          t.categorySettings.find((c) => c.category === category) || t;
        return (
          <div key={category} className="panel">
            <h3>
              {category} · {open ? 'Open' : 'Closed'}
            </h3>
            {owner && (
              <div className="row">
                {cfg.numGroups * cfg.teamsPerGroup -
                  entries.filter((e) => e.status === 'Approved').length}{' '}
                unreserved slots
                <button
                  disabled={busy}
                  onClick={() => send(category, open ? 'close' : 'open')}
                >
                  {open ? 'Close entries' : 'Open entries'}
                </button>
              </div>
            )}
            {entries.map((e) => (
              <div className="row" key={e._id}>
                {e.name} · {e.players.join(' / ')} · {e.status}
                {owner &&
                  (e.status === 'Approved' ? (
                    <button onClick={() => place(e)}>Place in setup</button>
                  ) : (
                    e.status !== 'Rejected' &&
                    ['Approved', 'Waitlisted', 'Rejected'].map((action) => (
                      <button
                        key={action}
                        disabled={busy}
                        onClick={() =>
                          send(category, action, { entryId: e._id })
                        }
                      >
                        {action}
                      </button>
                    ))
                  ))}
              </div>
            ))}
            {open && !user && (
              <Link to="/login">Log in as a player to enter</Link>
            )}
            {open && user?.role === 'Player' && !entries.length && (
              <form
                className="row"
                onSubmit={(ev) => {
                  ev.preventDefault();
                  const form = new FormData(ev.currentTarget);
                  send(category, 'request', {
                    name: form.get('team'),
                    players: form.getAll('player'),
                  });
                }}
              >
                {!single && (
                  <input
                    name="team"
                    placeholder="Team name"
                    aria-label="Team name"
                  />
                )}
                <input
                  name="player"
                  required
                  placeholder="Your name"
                  aria-label="Your name"
                />
                {!single && (
                  <input
                    name="player"
                    required
                    placeholder="Partner name"
                    aria-label="Partner name"
                  />
                )}
                <button disabled={busy}>Request entry</button>
              </form>
            )}
          </div>
        );
      })}
    </section>
  );
}
