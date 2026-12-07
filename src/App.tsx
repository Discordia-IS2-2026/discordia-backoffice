import { BrowserRouter, Routes, Route, Navigate, Outlet } from "react-router-dom";
import { AuthProvider } from "./lib/authContext";
import { StaffProtectedRoute } from "./routes/StaffProtectedRoute";
import { StaffLoginPage } from "./pages/StaffLoginPage";
import { StaffHomePage } from "./pages/StaffHomePage";
import { StaffServersPage } from "./pages/StaffServersPage";
import { StaffUsersPage } from "./pages/StaffUsersPage";
import { StaffUserDossierPage } from "./pages/StaffUserDossierPage";
import { StaffServerDossierPage } from "./pages/StaffServerDossierPage";
import { StaffMetricsPage } from "./pages/StaffMetricsPage";
import { UnauthorizedPage } from "./pages/UnauthorizedPage";
import { StaffIncidentsPage } from "./pages/StaffIncidentsPage";

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<StaffLoginPage />} />
          <Route path="/unauthorized" element={<UnauthorizedPage />} />

          <Route
            element={
              <StaffProtectedRoute>
                <Outlet />
              </StaffProtectedRoute>
            }
          >
            <Route path="/staff" element={<StaffHomePage />} />
            <Route path="/staff/users" element={<StaffUsersPage />} />
            <Route path="/staff/users/:userId/dossier" element={<StaffUserDossierPage />} />
            <Route path="/staff/servers" element={<StaffServersPage />} />
            <Route path="/staff/servers/:serverId/dossier" element={<StaffServerDossierPage />} />
            <Route path="/staff/metrics" element={<StaffMetricsPage />} />
            <Route path="/staff/incidents" element={<StaffIncidentsPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/staff" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
