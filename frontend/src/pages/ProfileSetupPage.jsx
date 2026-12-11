import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { profileAPI } from '../services/api';
import { ArrowLeft, ArrowRight, ChevronDown, Loader2 } from 'lucide-react';
import StepIdentity from '../components/onboarding/StepIdentity';
import StepAbout from '../components/onboarding/StepAbout';
import StepCareer from '../components/onboarding/StepCareer';
import StepPhotos from '../components/onboarding/StepPhotos';
import StepPrompts from '../components/onboarding/StepPrompts';
import StepFilters from '../components/onboarding/StepFilters';
import LivePreview, { ageFrom } from '../components/onboarding/LivePreview';
import '../styles/profile.css';

// Rascunho do passo a passo: se a página recarregar ou der erro, nada se perde.
// Fotos ficam de fora (arquivos não cabem no armazenamento da sessão).
const DRAFT_KEY = 'onematch-setup-draft';

function readDraft(key) {
  try {
    return JSON.parse(sessionStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
}

// Uma pergunta por tela. `optional` mostra o "Pular".
const SCREENS = [
  { key: 'name', title: 'Como você quer ser chamado(a)?', hint: 'É o nome que aparece no seu perfil.' },
  { key: 'birth', title: 'Quando você nasceu?', hint: 'No perfil aparece só a idade.' },
  { key: 'gender', title: 'Quem você quer conhecer?' },
  { key: 'about', title: 'Um pouco sobre você', hint: 'Tudo aqui é opcional e dá para mudar depois.', optional: true },
  { key: 'career', title: 'Trabalho e estudo', hint: 'Também opcional.', optional: true },
  { key: 'photos', title: 'Suas fotos', hint: 'Até 6. A primeira aparece no topo do seu perfil.', optional: true },
  { key: 'prompts', title: 'Suas respostas', hint: 'Escolha até 3 perguntas. Elas dão assunto para quem te curtir.', optional: true },
  { key: 'filters', title: 'Quem você quer ver', hint: 'Sua cidade e quem aparece no seu Explorar.' },
];

export default function ProfileSetupPage() {
  const { user, updateProfile, loadProfile } = useAuth();
  const draftKey = `${DRAFT_KEY}-${user?.id ?? ''}`;
  const [draft] = useState(() => readDraft(draftKey));
  const [screenIndex, setScreenIndex] = useState(() => Math.min(draft?.screenIndex || 0, SCREENS.length - 1));
  const [direction, setDirection] = useState(1);
  const [showPreview, setShowPreview] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    display_name: '',
    date_of_birth: '',
    gender: '',
    looking_for: '',
    bio: '',
    height_cm: '',
    religion: '',
    politics: '',
    children: '',
    education: '',
    university: '',
    job_title: '',
    company: '',
    prompts: [], // Array of { question, answer }
    city: '',
    state: '',
    latitude: null,
    longitude: null,
    max_distance_km: 50,
    min_age_preference: 18,
    max_age_preference: 99,
    filter_min_height: '',
    filter_max_height: '',
    filter_education: [],
    filter_religion: [],
    filter_politics: [],
    ...(draft?.formData || {}),
    photos: Array(6).fill(null), // Array of { file, preview, caption, is_primary }
  });

  useEffect(() => {
    try {
      const { photos, ...rest } = formData;
      sessionStorage.setItem(draftKey, JSON.stringify({ screenIndex, formData: rest }));
    } catch {
      // sem armazenamento: só não guarda o rascunho
    }
  }, [formData, screenIndex, draftKey]);

  const screen = SCREENS[screenIndex];
  const isLast = screenIndex === SCREENS.length - 1;

  const validateStep = () => {
    setError('');
    if (screen.key === 'name' && !formData.display_name.trim()) {
      setError('Escreva como você quer ser chamado(a).');
      return false;
    }
    if (screen.key === 'birth') {
      const age = ageFrom(formData.date_of_birth);
      if (age === null) {
        setError('Escolha dia, mês e ano.');
        return false;
      }
      if (age < 18 || age > 99) {
        setError('Você deve ter entre 18 e 99 anos para criar uma conta no OneMatch.');
        return false;
      }
    }
    if (screen.key === 'gender' && (!formData.gender || !formData.looking_for)) {
      setError('Escolha as duas opções.');
      return false;
    }
    if (screen.key === 'filters' && (!formData.city || !formData.state)) {
      setError('Informe seu estado e sua cidade.');
      return false;
    }
    return true;
  };

  const goTo = (index, dir) => {
    setError('');
    setDirection(dir);
    window.scrollTo(0, 0);
    setScreenIndex(Math.min(Math.max(index, 0), SCREENS.length - 1));
  };

  const nextStep = () => {
    if (validateStep()) goTo(screenIndex + 1, 1);
  };

  const prevStep = () => goTo(screenIndex - 1, -1);

  const skipStep = () => goTo(screenIndex + 1, 1);

  const handleSubmit = async () => {
    if (!validateStep()) return;
    setIsLoading(true);

    try {
      // 1. Atualizar Profile
      // Removendo campos que não vão pro profile model (date_of_birth, photos, prompts)
      const { date_of_birth, photos, prompts, ...profileData } = formData;

      // Converte vazios de height para null pra não bugar BD numérico
      if (profileData.height_cm === '') profileData.height_cm = null;
      if (profileData.filter_min_height === '') profileData.filter_min_height = null;
      if (profileData.filter_max_height === '') profileData.filter_max_height = null;

      const profileResult = await updateProfile(profileData);

      if (!profileResult.success) throw new Error('Erro ao salvar perfil');

      // 2. Atualizar Date of Birth (vai pro CustomUser)
      await profileAPI.updateDateOfBirth(date_of_birth);

      // 3. Upload Fotos
      for (let i = 0; i < photos.length; i++) {
        const photo = photos[i];
        if (photo?.file) {
          const fd = new FormData();
          fd.append('image', photo.file);
          fd.append('is_primary', photo.is_primary ? 'true' : 'false');
          if (photo.caption) fd.append('caption', photo.caption);
          await profileAPI.uploadPhoto(fd);
        }
      }

      // 4. Salvar Prompts
      for (const prompt of prompts) {
        if (prompt.question && prompt.answer) {
          await profileAPI.createPrompt({ question: prompt.question, answer: prompt.answer });
        }
      }

      // O perfil guardado no app foi salvo antes das fotos e respostas: busca de novo
      // para o Perfil e o Explorar já abrirem com tudo
      await loadProfile();
      sessionStorage.removeItem(draftKey);
      navigate('/discover');
    } catch (err) {
      console.error(err);
      setError('Erro ao salvar o perfil. Tente novamente.');
      setIsLoading(false);
    }
  };

  // Enter avança (no último passo, só o botão envia)
  const onFormSubmit = (e) => {
    e.preventDefault();
    if (!isLast) nextStep();
  };

  // O perfil em construção, no formato que o cartão de perfil entende
  const previewProfile = useMemo(() => ({
    display_name: formData.display_name.trim() || 'Seu nome',
    age: ageFrom(formData.date_of_birth),
    city: formData.city,
    state: formData.state,
    bio: formData.bio,
    height_cm: formData.height_cm,
    religion: formData.religion,
    politics: formData.politics,
    children: formData.children,
    education: formData.education,
    university: formData.university,
    job_title: formData.job_title,
    company: formData.company,
    photos: formData.photos
      .map((p, i) => p && { id: `nova-${i}`, image: p.preview, caption: p.caption, is_primary: p.is_primary })
      .filter(Boolean),
    prompts: formData.prompts
      .filter((p) => p.answer?.trim())
      .map((p, i) => ({ id: `resposta-${i}`, question: p.question, answer: p.answer })),
  }), [formData]);

  const progress = (screenIndex + 1) / SCREENS.length;

  let content = null;
  if (screen.key === 'name') content = <StepIdentity part="name" formData={formData} setFormData={setFormData} />;
  if (screen.key === 'birth') content = <StepIdentity part="birth" formData={formData} setFormData={setFormData} />;
  if (screen.key === 'gender') content = <StepIdentity part="gender" formData={formData} setFormData={setFormData} />;
  if (screen.key === 'about') content = <StepAbout formData={formData} setFormData={setFormData} />;
  if (screen.key === 'career') content = <StepCareer formData={formData} setFormData={setFormData} />;
  if (screen.key === 'photos') content = <StepPhotos formData={formData} setFormData={setFormData} />;
  if (screen.key === 'prompts') content = <StepPrompts formData={formData} setFormData={setFormData} />;
  if (screen.key === 'filters') content = <StepFilters formData={formData} setFormData={setFormData} />;

  return (
    <div className="min-h-dvh bg-canvas flex flex-col">
      <header className="sticky top-0 z-20 bg-canvas" style={{ paddingTop: 'var(--sat, env(safe-area-inset-top))' }}>
        <div
          className="h-[3px] bg-line/10 overflow-hidden"
          role="progressbar"
          aria-label="Progresso do perfil"
          aria-valuemin={0}
          aria-valuemax={SCREENS.length}
          aria-valuenow={screenIndex + 1}
        >
          <div className="ob-progress h-full bg-act-500" style={{ transform: `scaleX(${progress})` }} />
        </div>
        <div className="w-full max-w-5xl mx-auto px-5 lg:px-8 h-14 flex items-center justify-between">
          {screenIndex > 0 ? (
            <button
              type="button"
              onClick={prevStep}
              disabled={isLoading}
              className="-ml-2 w-10 h-10 rounded-full flex items-center justify-center text-gray-300 hover:text-gray-100 hover:bg-fg/5 transition-colors"
              aria-label="Voltar"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          ) : <span />}
          {screen.optional && (
            <button
              type="button"
              onClick={skipStep}
              className="-mr-2 px-3 py-2 rounded-full text-sm font-semibold text-gray-300 hover:text-gray-100 hover:bg-fg/5 transition-colors"
            >
              Pular
            </button>
          )}
        </div>
      </header>

      <div className="flex-1 w-full max-w-5xl mx-auto px-5 lg:px-8 flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-16">
        <form onSubmit={onFormSubmit} noValidate className="flex-1 flex flex-col w-full max-w-lg mx-auto lg:mx-0 min-w-0">
          <div key={screen.key} className={`ob-step pt-2 ${direction < 0 ? 'is-back' : ''}`}>
            <h1 className="font-heading text-[2rem] leading-[1.15] text-gray-100">{screen.title}</h1>
            {screen.hint && <p className="text-gray-400 mt-2">{screen.hint}</p>}
            <div className="mt-8">{content}</div>
          </div>

          {error && (
            <p role="alert" className="mt-6 px-4 py-3 rounded-field bg-red-500/10 text-red-400 text-sm">
              {error}
            </p>
          )}

          {/* Prévia no celular: abaixo do formulário, recolhida */}
          <div className="lg:hidden mt-8">
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              aria-expanded={showPreview}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-act-400 hover:text-act-300 transition-colors"
            >
              {showPreview ? 'Esconder prévia' : 'Ver como fica'}
              <ChevronDown className={`w-4 h-4 transition-transform ${showPreview ? 'rotate-180' : ''}`} />
            </button>
            {showPreview && (
              <LivePreview profile={previewProfile} className="mt-4" frameClassName="max-h-[70dvh]" label="Assim os outros vão te ver" />
            )}
          </div>

          <div
            className="sticky bottom-0 mt-auto pt-6 bg-canvas"
            style={{ paddingBottom: 'calc(var(--sab, env(safe-area-inset-bottom)) + 16px)' }}
          >
            {isLast ? (
              <button type="button" onClick={handleSubmit} disabled={isLoading} className="btn-primary w-full text-base">
                <span className="flex items-center justify-center gap-2">
                  {isLoading ? <Loader2 className="w-5 h-5 animate-spin" aria-label="Salvando" /> : <>Começar a explorar <ArrowRight className="w-5 h-5" /></>}
                </span>
              </button>
            ) : (
              <button type="submit" className="btn-primary w-full text-base">
                <span className="flex items-center justify-center gap-2">
                  Continuar <ArrowRight className="w-5 h-5" />
                </span>
              </button>
            )}
          </div>
        </form>

        {/* Prévia no computador: fixa à direita */}
        <aside className="hidden lg:block pt-2 pb-10">
          <LivePreview profile={previewProfile} className="sticky top-24" frameClassName="max-h-[calc(100dvh-9rem)]" label="Assim os outros vão te ver" />
        </aside>
      </div>
    </div>
  );
}
