import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  useLocation,
} from 'react-router-dom';
import { useAuth } from './context/session';
import { AuthProvider } from './context/AuthContext';
import Navbar from './components/Navbar';
import Login from './pages/Login';
import Register from './pages/Register';
import Verify from './pages/Verify';
import Dashboard from './pages/Dashboard';
import Landing from './pages/Landing';
import CreateTournament from './pages/CreateTournament';
import TournamentDetail from './pages/TournamentDetail';
import NotFound from './pages/NotFound';
import AIChatbot from './components/AIChatbot';
import SpotlightBackground from '@/components/ui/spotlight-background';
import { lazy, Suspense } from 'react';
const DemoOne = lazy(() => import('./pages/Demo'));
import Tournament from './components/Tournament';
import Board from './components/Board';
import './court.css';

const PrivateRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return null;
  return user ? children : <Navigate to="/login" />;
};

const AdminRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return null;
  return user && user.role === 'Admin' ? children : <Navigate to="/" />;
};

function AppContent() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="loading-screen-full">
        <div className="spinner-ring"></div>
      </div>
    );
  }

  return (
    <SpotlightBackground>
      <div
        className="app-container"
        style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}
      >
        <Navbar />
        <main style={{ flexGrow: 1 }}>
          <Routes>
            <Route path="/tournaments" element={<Tournament />} />
            <Route
              path="/matches/:id"
              element={<Board key={location.pathname} />}
            />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/verify" element={<Verify />} />
            <Route
              path="/demo"
              element={
                <Suspense fallback={<p>Loading demo…</p>}>
                  <DemoOne />
                </Suspense>
              }
            />
            <Route path="/" element={user ? <Dashboard /> : <Landing />} />
            <Route
              path="/create-tournament"
              element={
                <PrivateRoute>
                  <AdminRoute>
                    <CreateTournament />
                  </AdminRoute>
                </PrivateRoute>
              }
            />
            <Route
              path="/tournaments/:id"
              element={<TournamentDetail key={location.pathname} />}
            />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </main>
        {!location.pathname.startsWith('/matches/') && (
          <AIChatbot key={user?._id || 'guest'} />
        )}
      </div>
    </SpotlightBackground>
  );
}

function App() {
  return (
    <AuthProvider>
      <Router>
        <AppContent />
      </Router>
    </AuthProvider>
  );
}

export default App;
