import { useEffect, useState } from 'react';
import { BadgeCheck, Camera, Loader2, X } from 'lucide-react';
import { profileAPI, apiErrorMessage } from '../../services/api';
import Portal from '../Portal';

/**
 * Verificação de identidade: o servidor sorteia um gesto, a pessoa tira uma
 * selfie fazendo o gesto, e a equipe compara com as fotos do perfil.
 * A selfie fica num armazenamento privado e não aparece no perfil.
 */
export default function VerificationModal({ onClose, onSubmitted }) {
  const [status, setStatus] = useState(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    profileAPI.getVerification()
      .then(({ data }) => setStatus(data))
      .catch((err) => setError(apiErrorMessage(err)));
  }, []);

  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  const pick = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setError('');
  };

  const submit = async () => {
    if (!file || !status?.gesture) return;
    setSending(true);
    setError('');
    const form = new FormData();
    form.append('selfie', file);
    form.append('gesture', status.gesture);
    try {
      const { data } = await profileAPI.submitVerification(form);
      onSubmitted?.(data);
    } catch (err) {
      setError(apiErrorMessage(err, 'Não foi possível enviar a selfie.'));
      setSending(false);
    }
  };

  return (
    <Portal><div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-4 animate-fade-in">
      <div className="glass-strong rounded-2xl p-6 max-w-sm w-full max-h-[90dvh] overflow-y-auto animate-fade-in-up">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <BadgeCheck className="w-6 h-6 text-sky-400" />
            <h3 className="text-lg font-bold">Verificar perfil</h3>
          </div>
          <button onClick={onClose} className="back-button-intercept text-gray-500 hover:text-gray-100" aria-label="Fechar">
            <X className="w-5 h-5" />
          </button>
        </div>

        {!status && !error && <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-purple-400" /></div>}

        {status && (
          <>
            <p className="text-sm text-gray-400 mb-4">
              Tire uma selfie agora fazendo o gesto abaixo. Nossa equipe compara com as suas fotos e libera o selo de verificado. A selfie não aparece no seu perfil.
            </p>
            <div className="rounded-2xl bg-purple-500/10 border border-[rgba(139,92,246,0.3)] p-4 mb-4 text-center">
              <p className="text-[11px] uppercase tracking-wide text-purple-300 mb-1">Gesto pedido</p>
              <p className="text-base font-semibold text-gray-100">{status.gesture}</p>
            </div>

            {preview ? (
              <img src={preview} alt="Sua selfie" className="w-full aspect-[3/4] object-cover rounded-2xl mb-4" />
            ) : null}

            <label className="w-full flex items-center justify-center gap-2 py-3 rounded-full border border-[rgba(139,92,246,0.3)] text-purple-300 text-sm font-medium cursor-pointer hover:bg-purple-500/10 transition-colors mb-3">
              <Camera className="w-4 h-4" /> {preview ? 'Tirar outra' : 'Abrir câmera'}
              <input type="file" accept="image/*" capture="user" className="hidden" onChange={pick} />
            </label>

            <button onClick={submit} disabled={!file || sending} className="w-full btn-primary !py-3 disabled:opacity-40">
              <span className="flex justify-center">{sending ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Enviar para análise'}</span>
            </button>
          </>
        )}

        {error && <p className="text-sm text-red-400 mt-3">{error}</p>}
      </div>
    </div></Portal>
  );
}
