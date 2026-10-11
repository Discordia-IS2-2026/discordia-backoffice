import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "./lib/authContext";
import { StaffProtectedRoute } from "./routes/StaffProtectedRoute";
import { StaffLoginPage } from "./pages/StaffLoginPage";
import { StaffHomePage } from "./pages/StaffHomePage";
import { StaffServersPage } from "./pages/StaffServersPage";
import { UnauthorizedPage } from "./pages/UnauthorizedPage";

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<StaffLoginPage />} />
          <Route path="/unauthorized" element={<UnauthorizedPage />} />

          <Route
            path="/staff"
            element={
              <StaffProtectedRoute>
                <StaffHomePage />
              </StaffProtectedRoute>
            }
          />

          <Route
            path="/staff/servers"
            element={
              <StaffProtectedRoute>
                <StaffServersPage />
              </StaffProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/staff" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
