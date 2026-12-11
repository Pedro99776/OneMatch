import { Component } from 'react';
import { useLocation } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import BrandMark from './BrandMark';

/**
 * Se uma tela quebrar, mostra uma mensagem com "Tentar de novo" em vez de
 * deixar o app inteiro em branco. Volta ao normal sozinho ao trocar de rota.
 */
class Boundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Erro na tela:', error, info?.componentStack);
  }

  componentDidUpdate(prev) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="min-h-dvh bg-canvas flex flex-col items-center justify-center text-center px-6" role="alert">
        <BrandMark size={44} showName={false} />
        <h1 className="mt-6 text-2xl font-heading text-gray-100">Algo deu errado nesta tela</h1>
        <p className="mt-2 text-gray-400 max-w-sm">
          O que você já preencheu continua salvo. Tente de novo; se repetir, recarregue o app.
        </p>
        <div className="mt-8 flex flex-col sm:flex-row gap-3">
          <button type="button" className="btn-primary" onClick={() => this.setState({ error: null })}>
            <span className="flex items-center gap-2"><RefreshCw className="w-4 h-4" /> Tentar de novo</span>
          </button>
          <button type="button" className="btn-secondary" onClick={() => window.location.reload()}>
            Recarregar
          </button>
        </div>
      </div>
    );
  }
}

export default function ErrorBoundary({ children }) {
  const location = useLocation();
  return <Boundary resetKey={location.pathname}>{children}</Boundary>;
}
