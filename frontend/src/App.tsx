import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth-context";
import { Layout } from "./components/Layout";
import { ToastProvider } from "./components/Toast";
import { AuthPage } from "./pages/AuthPage";
import { CreateGroupPage } from "./pages/CreateGroupPage";
import { DashboardPage } from "./pages/DashboardPage";
import { GardenPage } from "./pages/GardenPage";
import { GroupPage } from "./pages/GroupPage";
import { JoinGroupPage } from "./pages/JoinGroupPage";
import { ProfilePage } from "./pages/ProfilePage";

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-cream-50">
        <div className="text-sm font-medium text-forest-600">
          Loading Quest-o-gram...
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth" replace />;
  }

  return <Layout>{children}</Layout>;
}

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            {/* Universal authentication routes */}
            <Route path="/auth" element={<AuthPage />} />
            <Route path="/forgot-password" element={<AuthPage />} />
            <Route path="/reset-password" element={<AuthPage />} />
            <Route path="/verify-email" element={<AuthPage />} />

            {/* Protected personal dashboard & workspace routes */}
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <DashboardPage view="all" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/my-shared-quests"
              element={
                <ProtectedRoute>
                  <DashboardPage view="created" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/joined-quests"
              element={
                <ProtectedRoute>
                  <DashboardPage view="joined" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/create"
              element={
                <ProtectedRoute>
                  <CreateGroupPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/join"
              element={
                <ProtectedRoute>
                  <JoinGroupPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/garden"
              element={
                <ProtectedRoute>
                  <GardenPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <ProfilePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/groups/:groupId"
              element={
                <ProtectedRoute>
                  <GroupPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}

export default App;
