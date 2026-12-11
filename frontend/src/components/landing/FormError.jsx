import { AlertCircle } from 'lucide-react';

/** Mensagem de erro discreta, logo acima do botão. */
export default function FormError({ children }) {
  if (!children) return null;
  return (
    <p role="alert" className="flex items-start gap-2 text-sm text-red-400">
      <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
      <span>{children}</span>
    </p>
  );
}
