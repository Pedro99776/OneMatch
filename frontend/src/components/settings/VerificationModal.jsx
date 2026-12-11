import { useEffect, useState } from 'react';
import { Camera, Loader2 } from 'lucide-react';
import { profileAPI, apiErrorMessage } from '../../services/api';
import Sheet from '../ui/Sheet';
import { Skeleton } from '../ui/Skeleton';

/**
 * Verificação de identidade: o servidor sorteia um gesto, a pessoa tira uma
 * selfie fazendo o gesto, e a equipe compara com as fotos do perfil.
 * A selfie fica num armazenamento privado e não aparece no perfil.
 */
export default function VerificationModal({ open, onClose, onSubmitted }) {
  const [status, setStatus] = useState(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  // Cada abertura começa do zero e pede um gesto ao servidor
  useEffect(() => {
    if (!open) return;
    setStatus(null);
    setFile(null);
    setPreview(null);
    setSending(false);
    setError('');
    profileAPI.getVerification()
      .then(({ data }) => setStatus(data))
      .catch((err) => setError(apiErrorMessage(err)));
  }, [open]);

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
    <Sheet
      open={open}
      onClose={onClose}
      title="Verificar perfil"
      maxWidth={440}
      footer={status && (
        <button type="button" onClick={submit} disabled={!file || sending} className="w-full btn-primary disabled:opacity-40">
          <span className="flex justify-center">{sending ? <Loader2 className="w-5 h-5 animate-spin" aria-label="Enviando" /> : 'Enviar para análise'}</span>
        </button>
      )}
    >
      {!status && !error && (
        <div className="space-y-3 pb-2" aria-hidden="true">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-20 w-full rounded-sheet mt-4" />
        </div>
      )}

      {status && (
        <>
          <p className="text-sm text-gray-400 mb-4">
            Tire uma selfie agora fazendo o gesto abaixo. Nossa equipe compara com as suas fotos e libera o selo de verificado. A selfie não aparece no seu perfil.
          </p>
          <div className="rounded-sheet bg-soft p-4 mb-4 text-center">
            <p className="text-sm font-semibold text-gray-400 mb-1">Gesto pedido</p>
            <p className="text-base font-semibold text-gray-100">{status.gesture}</p>
          </div>

          {preview && (
            <img src={preview} alt="Sua selfie" className="w-full aspect-[3/4] object-cover rounded-sheet mb-4" />
          )}

          <label className="w-full flex items-center justify-center gap-2 py-3 rounded-full border border-line/20 text-gray-200 text-sm font-semibold cursor-pointer hover:bg-fg/5 transition-colors mb-2">
            <Camera className="w-4 h-4" /> {preview ? 'Tirar outra' : 'Abrir câmera'}
            <input type="file" accept="image/*" capture="user" className="sr-only" onChange={pick} />
          </label>
        </>
      )}

      {error && <p role="alert" className="text-sm text-red-400 mt-3 pb-2">{error}</p>}
    </Sheet>
  );
}
