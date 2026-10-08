import { BrowserRouter, Routes, Route, Navigate, Outlet } from "react-router-dom";
import { AuthProvider } from "./lib/authContext";
import { StaffProtectedRoute } from "./routes/StaffProtectedRoute";
import { StaffLoginPage } from "./pages/StaffLoginPage";
import { StaffHomePage } from "./pages/StaffHomePage";
import { StaffUsersPage } from "./pages/StaffUsersPage";
import { UnauthorizedPage } from "./pages/UnauthorizedPage";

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
          </Route>

          <Route path="*" element={<Navigate to="/staff" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
