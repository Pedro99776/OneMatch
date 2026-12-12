import ErrorBoundary from './components/ErrorBoundary';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { AuthProvider } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { ThemeProvider } from './contexts/ThemeContext';
import ProtectedRoute from './components/ProtectedRoute';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ProfileSetupPage from './pages/ProfileSetupPage';
import DiscoveryPage from './pages/DiscoveryPage';
import ChatPage from './pages/ChatPage';
import ProfilePage from './pages/ProfilePage';
import LikesPage from './pages/LikesPage';

function BackButtonHandler() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const handleBackButton = () => {
      // Verifica se há algum botão com a classe 'back-button-intercept' (modais abertos)
      // A janela de cima é a última no DOM (as janelas abrem por portal no <body>)
      const intercepts = document.querySelectorAll('.back-button-intercept');
      const interceptButton = intercepts[intercepts.length - 1];
      if (interceptButton) {
        interceptButton.click();
        return;
      }

      // Telas-raiz: o gesto de voltar sai do app
      const exitRoutes = ['/discover', '/login', '/'];
      // Telas que sempre voltam para o feed (podem ter sido abertas por um
      // push, sem tela anterior no histórico, e aí navigate(-1) fecharia o app)
      const backToFeedRoutes = ['/chat', '/profile'];

      if (exitRoutes.includes(location.pathname)) {
        CapacitorApp.exitApp();
      } else if (backToFeedRoutes.includes(location.pathname)) {
        navigate('/discover', { replace: true });
      } else if (window.history.state?.idx > 0) {
        navigate(-1);
      } else {
        navigate('/discover', { replace: true });
      }
    };

    const listener = CapacitorApp.addListener('backButton', handleBackButton);

    return () => {
      listener.then(l => l.remove());
    };
  }, [location, navigate]);

  return null;
}

export default function App() {
  // Push notifications inicializadas no AuthContext ao logar

  return (
    <ThemeProvider>
      <BrowserRouter>
        <BackButtonHandler />
        <AuthProvider>
          <ToastProvider>
            <ErrorBoundary>
            <Routes>
            {/* Public Routes */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />

            {/* Protected Routes */}
            <Route
              path="/profile/setup"
              element={
                <ProtectedRoute>
                  <ProfileSetupPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/discover"
              element={
                <ProtectedRoute>
                  <DiscoveryPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/likes"
              element={
                <ProtectedRoute>
                  <LikesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/chat"
              element={
                <ProtectedRoute>
                  <ChatPage />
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
              path="/profile/settings"
              element={
                <ProtectedRoute>
                  <ProfilePage section="settings" />
                </ProtectedRoute>
              }
            />

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </ErrorBoundary>
          </ToastProvider>
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}
