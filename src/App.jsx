import { Navigate, Route, Routes } from 'react-router-dom';
import { isAuthenticated } from './auth';
import LoginPage from './pages/LoginPage';
import HomePage from './pages/HomePage';
import DecisionDashboardPage from './pages/DecisionDashboardPage';
import AlertsPage from './pages/AlertsPage';
import AutoClearancePage from './pages/AutoClearancePage';

function RequireAuth({ children }) {
  return isAuthenticated() ? children : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/home"
        element={
          <RequireAuth>
            <HomePage />
          </RequireAuth>
        }
      />
      <Route
        path="/marksmart/decision-dashboard"
        element={
          <RequireAuth>
            <DecisionDashboardPage />
          </RequireAuth>
        }
      />
      <Route
        path="/marksmart/alerts"
        element={
          <RequireAuth>
            <AlertsPage />
          </RequireAuth>
        }
      />
      <Route
        path="/marksmart/auto-clearance"
        element={
          <RequireAuth>
            <AutoClearancePage />
          </RequireAuth>
        }
      />
      <Route path="*" element={<Navigate to={isAuthenticated() ? '/home' : '/login'} replace />} />
    </Routes>
  );
}
