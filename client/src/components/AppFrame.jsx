import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function AppFrame({ children, compact = false }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  function signOut() {
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="app-frame">
      <header className="topbar">
        <Link className="brand" to="/" aria-label="Hooklet home">
          <span className="brand-mark" aria-hidden="true">
            H
          </span>
          <span>hooklet</span>
        </Link>
        <div className="topbar-account">
          {!compact && user?.email && <span className="account-email">{user.email}</span>}
          <button type="button" className="button button-quiet button-small" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>
      {children}
    </div>
  );
}
