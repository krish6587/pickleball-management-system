import { Link } from 'react-router-dom';
export default function Home() {
  return (
    <section className="ds hero">
      <div>
        <small> DINKSYNC / PICKLEBALL </small>
        <h1>
          Run your pickleball tournament <span>from one screen.</span>
        </h1>
        <p>Create fixtures, score matches and share live standings.</p>
        <div className="row">
          <Link className="action" to="/create-tournament">
            Create Tournament
          </Link>
          <Link className="outline" to="/tournaments">
            View Tournaments
          </Link>
          <Link to="/demo">Try demo ↗</Link>
        </div>
      </div>
      <Link to="/demo" className="panel preview">
        <small>DEMO • GROUP A</small>
        <div>
          Comets <strong>08</strong>
        </div>
        <div>
          Falcons <strong>06</strong>
        </div>
        <small>Open practice court ↗</small>
      </Link>
    </section>
  );
}
