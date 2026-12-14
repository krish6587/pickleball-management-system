import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/session';
export default function Navbar() {
  const { user, logout } = useAuth();
  const [open, show] = useState(false);
  return (
    <header className="ds bar">
      <Link className="brand" to="/">
        Dink<span>Sync</span>
      </Link>
      <nav className={open ? 'shown' : ''} onClick={() => show(false)}>
        <Link to="/">{user ? 'Dashboard' : 'Home'}</Link>
        <Link to="/tournaments">Tournaments</Link>
        <Link to="/demo">Try demo</Link>
        {!user && <Link to="/register">Sign up</Link>}
      </nav>
      {user ? (
        <button onClick={logout}>Log out</button>
      ) : (
        <Link className="action" to="/login">
          Login
        </Link>
      )}
      <button
        className="menu"
        aria-expanded={open}
        aria-label="Menu"
        onClick={() => show(!open)}
        onKeyDown={(e) => e.key === 'Escape' && show(false)}
      >
        {open ? '×' : '☰'}
      </button>
    </header>
  );
}
