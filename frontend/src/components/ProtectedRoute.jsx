import { Navigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import BrandMark from './BrandMark';

export default function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      // Só o símbolo, sem texto: a sessão costuma carregar rápido, e o fade
      // atrasado evita piscar o símbolo quando ela já está pronta.
      <div className="min-h-dvh bg-canvas flex items-center justify-center" role="status" aria-label="Carregando">
        <BrandMark size={48} showName={false} className="opacity-0 animate-fade-in [animation-delay:300ms]" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return children;
}
