import BrandMark from '../BrandMark';

/**
 * Painel vinho à esquerda das telas de entrada (só em telas grandes).
 * Sem `children`, mostra o nome OneMatch; com `children`, a frase dada.
 */
export default function AuthPanel({ children }) {
  return (
    <div className="hidden lg:flex lg:w-1/2 bg-moment items-center justify-center p-12">
      <div className="max-w-md text-center">
        <BrandMark tile size={96} showName={false} />
        {children ? (
          <p className="mt-8 font-heading text-4xl leading-tight text-white">{children}</p>
        ) : (
          <p className="mt-6 font-heading text-4xl text-white">OneMatch</p>
        )}
      </div>
    </div>
  );
}
