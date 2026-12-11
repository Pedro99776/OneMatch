import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  User, Camera, LogOut, Loader2, Trash2, Pencil, Lock, LocateFixed, MessageSquareQuote,
  Eye, Plus, CalendarClock, Star, Settings, ArrowLeft, ChevronRight, MoreHorizontal, MapPin,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { profileAPI, storeTokens, clearStoredSession, apiErrorMessage } from '../services/api';
import { reverseGeocode } from '../services/geocoding';
import AppLayout from '../components/AppLayout';
import { educationOptions, religionOptions, politicsOptions, childrenOptions } from '../data/choices';
import { PROMPTS_LIST } from '../data/promptsList';
import { useToast } from '../contexts/ToastContext';
import RangeSlider from '../components/RangeSlider';
import ProfilePreviewModal from '../components/profile/ProfilePreviewModal';
import ThemeToggle from '../components/ThemeToggle';
import TrustCard from '../components/settings/TrustCard';
import PrivacyCard from '../components/settings/PrivacyCard';
import { Geolocation } from '@capacitor/geolocation';
import { Capacitor } from '@capacitor/core';
import SectionCard, { SectionAction } from '../components/ui/SectionCard';
import Sheet from '../components/ui/Sheet';
import { profileCompletion } from '../components/nav/useNavItems';
import LivePreview from '../components/onboarding/LivePreview';
import { chipClass } from '../components/onboarding/fields';
import '../styles/profile.css';

// Campos do formulário "Informações" que mudam o cartão do perfil
const INFO_FIELDS = [
  'display_name', 'bio', 'gender', 'looking_for', 'height_cm', 'religion', 'politics', 'children',
  'education', 'university', 'job_title', 'company', 'city', 'state',
];

/**
 * Guarda o último valor não vazio: a janela continua mostrando o conteúdo
 * enquanto anima a saída, mesmo depois de o estado voltar a null.
 */
function useLingering(value) {
  const ref = useRef(value);
  if (value) ref.current = value;
  return value || ref.current;
}

/** Anel de perfil completo em volta da foto. */
function CompletionRing({ value, size = 128, stroke = 4, children }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-line/15" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value / 100)}
          className="pf-ring stroke-act-500"
        />
      </svg>
      <div className="absolute rounded-full overflow-hidden" style={{ inset: stroke + 4 }}>{children}</div>
    </div>
  );
}

function ageFromDob(dob) {
  if (!dob) return null;
  const d = new Date(`${dob}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - d.getFullYear();
  const m = today.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < d.getDate())) age--;
  return age;
}

export default function ProfilePage({ section = 'profile' }) {
  const { profile, updateProfile, logout, loadProfile } = useAuth();
  const navigate = useNavigate();
  const [isEditingInfo, setIsEditingInfo] = useState(false);
  const [isEditingPreferences, setIsEditingPreferences] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [passwordData, setPasswordData] = useState({ current_password: '', new_password: '' });
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [profileError, setProfileError] = useState('');
  
  // Novos recursos
  const { user } = useAuth();
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  
  const [localPhotos, setLocalPhotos] = useState([]);
  const [draggedPhotoId, setDraggedPhotoId] = useState(null);
  const [captionModalPhoto, setCaptionModalPhoto] = useState(null);
  const [captionText, setCaptionText] = useState('');
  
  const [showPromptModal, setShowPromptModal] = useState(false);
  const [promptData, setPromptData] = useState({ id: null, question: '', answer: '' });
  
  const [showDobModal, setShowDobModal] = useState(false);
  const [dobText, setDobText] = useState(user?.date_of_birth || '');
  const [isChangingDob, setIsChangingDob] = useState(false);

  const [uploadPreview, setUploadPreview] = useState(null);

  
  const [photoMenu, setPhotoMenu] = useState(null);
  // Confirmação de exclusão (foto ou resposta), na janela do app
  const [toDelete, setToDelete] = useState(null);
  const [isRemovingItem, setIsRemovingItem] = useState(false);
  const photoInputRef = useRef(null);
  // Conteúdo das janelas continua visível enquanto elas fecham
  const menuPhoto = useLingering(photoMenu);
  const pendingUpload = useLingering(uploadPreview);

  const toast = useToast();

  const [formData, setFormData] = useState({
    display_name: profile?.display_name || '',
    bio: profile?.bio || '',
    gender: profile?.gender || '',
    looking_for: profile?.looking_for || '',
    city: profile?.city || '',
    state: profile?.state || '',
    latitude: profile?.latitude || null,
    longitude: profile?.longitude || null,
    max_distance_km: profile?.max_distance_km || 50,
    min_age_preference: profile?.min_age_preference || 18,
    max_age_preference: profile?.max_age_preference || 99,
    height_cm: profile?.height_cm || '',
    religion: profile?.religion || '',
    politics: profile?.politics || '',
    children: profile?.children || '',
    education: profile?.education || '',
    university: profile?.university || '',
    job_title: profile?.job_title || '',
    company: profile?.company || '',
    filter_min_height: profile?.filter_min_height || '',
    filter_max_height: profile?.filter_max_height || '',
    filter_education: profile?.filter_education || [],
    filter_religion: profile?.filter_religion || [],
    filter_politics: profile?.filter_politics || [],
  });

  const handleMultiSelect = (name, value) => {
    const currentList = formData[name] || [];
    let newList;
    if (currentList.includes(value)) {
      newList = currentList.filter(item => item !== value);
    } else {
      newList = [...currentList, value];
    }
    setFormData({ ...formData, [name]: newList });
  };

  const isHeightError = formData.height_cm && (formData.height_cm < 100 || formData.height_cm > 250);

  const [isLocating, setIsLocating] = useState(false);

  // Sync state if profile loads later
  useEffect(() => {
    if (profile) {
      setFormData(prev => ({
        ...prev,
        ...profile,
        height_cm: profile.height_cm || '',
        filter_min_height: profile.filter_min_height || '',
        filter_max_height: profile.filter_max_height || '',
        filter_education: profile.filter_education || [],
        filter_religion: profile.filter_religion || [],
        filter_politics: profile.filter_politics || [],
      }));
      setLocalPhotos(profile.photos || []);
    }
  }, [profile]);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSave = async () => {
    setProfileError('');
    let minAge = parseInt(formData.min_age_preference) || 18;
    let maxAge = parseInt(formData.max_age_preference) || 99;
    
    if (minAge < 18 || maxAge < 18) {
      setProfileError('A idade mínima permitida é 18 anos.');
      return;
    }
    if (minAge > maxAge) {
      setProfileError('A idade mínima não pode ser maior que a máxima.');
      return;
    }
    
    const validatedData = {
      ...formData,
      min_age_preference: minAge,
      max_age_preference: maxAge,
      height_cm: formData.height_cm === '' ? null : formData.height_cm,
      filter_min_height: formData.filter_min_height === '' ? null : formData.filter_min_height,
      filter_max_height: formData.filter_max_height === '' ? null : formData.filter_max_height,
    };
    
    setIsSaving(true);
    const result = await updateProfile(validatedData);
    setIsSaving(false);
    if (result.success) {
      setIsEditingInfo(false);
      setIsEditingPreferences(false);
      toast.success('Perfil atualizado.');
    } else {
      const err = result.error;
      const first = err && typeof err === 'object' ? Object.values(err)[0] : null;
      setProfileError(Array.isArray(first) ? first[0] : (typeof first === 'string' ? first : 'Não foi possível salvar. Confira os campos.'));
    }
  };

  const handleCancelInfo = () => {
    setIsEditingInfo(false);
    setProfileError('');
    if (profile) {
      setFormData(prev => ({
        ...prev,
        ...profile,
        height_cm: profile.height_cm || '',
        filter_min_height: profile.filter_min_height || '',
        filter_max_height: profile.filter_max_height || '',
        filter_education: profile.filter_education || [],
        filter_religion: profile.filter_religion || [],
        filter_politics: profile.filter_politics || [],
      }));
    }
  };

  const handleCancelPreferences = () => {
    setIsEditingPreferences(false);
    setProfileError('');
    if (profile) {
      setFormData(prev => ({
        ...prev,
        ...profile,
        height_cm: profile.height_cm || '',
        filter_min_height: profile.filter_min_height || '',
        filter_max_height: profile.filter_max_height || '',
        filter_education: profile.filter_education || [],
        filter_religion: profile.filter_religion || [],
        filter_politics: profile.filter_politics || [],
      }));
    }
  };

  const handleGetLocation = async () => {
    setIsLocating(true);
    try {
      if (Capacitor.isNativePlatform()) {
        const perm = await Geolocation.checkPermissions();
        if (perm.location !== 'granted') {
          const req = await Geolocation.requestPermissions();
          if (req.location !== 'granted') {
            toast.error("Permissão de localização negada.", { id: 'geo_error' });
            setIsLocating(false);
            return;
          }
        }
        const pos = await Geolocation.getCurrentPosition({ timeout: 10000, enableHighAccuracy: true });
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const geoResult = await reverseGeocode(lat, lng);
        setFormData(prev => ({
          ...prev,
          latitude: lat,
          longitude: lng,
          city: geoResult?.city || prev.city,
          state: geoResult?.state || prev.state
        }));
        setIsLocating(false);
      } else {
        if (!navigator.geolocation) {
          toast.error("Seu navegador não suporta geolocalização.", { id: 'geo_error' });
          setIsLocating(false);
          return;
        }
        navigator.geolocation.getCurrentPosition(async (position) => {
          const lat = position.coords.latitude;
          const lng = position.coords.longitude;
          const geoResult = await reverseGeocode(lat, lng);
          setFormData(prev => ({
            ...prev,
            latitude: lat,
            longitude: lng,
            city: geoResult?.city || prev.city,
            state: geoResult?.state || prev.state
          }));
          setIsLocating(false);
        }, (error) => {
          console.error(error);
          toast.error("Não foi possível obter sua localização. Verifique as permissões do navegador.", { id: 'geo_error' });
          setIsLocating(false);
        }, { timeout: 10000, enableHighAccuracy: true });
      }
    } catch (error) {
      console.error(error);
      toast.error("Não foi possível obter sua localização.", { id: 'geo_error' });
      setIsLocating(false);
    }
  };

  const compressImage = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target.result;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;
          const MAX_WIDTH = 1200;
          const MAX_HEIGHT = 1200;
          if (width > height) {
            if (width > MAX_WIDTH) { height *= MAX_WIDTH / width; width = MAX_WIDTH; }
          } else {
            if (height > MAX_HEIGHT) { width *= MAX_HEIGHT / height; height = MAX_HEIGHT; }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          canvas.toBlob((blob) => {
            if (!blob) return reject(new Error('Canvas is empty'));
            resolve(new File([blob], file.name, { type: 'image/jpeg', lastModified: Date.now() }));
          }, 'image/jpeg', 0.8);
        };
        img.onerror = (error) => reject(error);
      };
      reader.onerror = (error) => reject(error);
    });
  };

  const handlePhotoUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast.error('Limite máximo de 5MB.'); return; }
    
    const previewUrl = URL.createObjectURL(file);
    setUploadPreview({ file, previewUrl, caption: '' });
    e.target.value = null;
  };

  const confirmUpload = async () => {
    if (!uploadPreview) return;
    setIsUploadingPhoto(true);
    try {
      const compressedFile = await compressImage(uploadPreview.file);
      const fd = new FormData();
      fd.append('image', compressedFile);
      if (uploadPreview.caption) fd.append('caption', uploadPreview.caption);
      if (!profile?.photos || profile.photos.length === 0) fd.append('is_primary', 'true');
      await profileAPI.uploadPhoto(fd);
      await loadProfile();
      setUploadPreview(null);
    } catch (err) {
      console.error(err);
      toast.error('Erro ao enviar foto.');
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    const { kind, id } = toDelete;
    setIsRemovingItem(true);
    try {
      if (kind === 'photo') await profileAPI.deletePhoto(id);
      else await profileAPI.deletePrompt(id);
      await loadProfile();
      setToDelete(null);
      toast.success(kind === 'photo' ? 'A foto foi excluída.' : 'A resposta foi excluída.');
    } catch (err) {
      toast.error(apiErrorMessage(err, kind === 'photo' ? 'Não foi possível excluir a foto.' : 'Não foi possível excluir a resposta.'));
    } finally {
      setIsRemovingItem(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setIsChangingPassword(true);
    try {
      const { data } = await profileAPI.changePassword(passwordData);
      // O servidor encerra as outras sessões e devolve tokens novos para este aparelho
      await storeTokens(data);
      toast.success('Senha alterada. Os outros aparelhos foram desconectados.');
      setShowPasswordModal(false);
      setPasswordData({ current_password: '', new_password: '' });
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Erro ao alterar senha.'));
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleDeleteAccount = async (e) => {
    e?.preventDefault();
    if (!deletePassword) {
      toast.error('Digite sua senha para confirmar.');
      return;
    }
    setIsDeleting(true);
    try {
      await profileAPI.deleteAccount(deletePassword);
      await clearStoredSession();
      window.location.href = '/';
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Erro ao excluir conta.'));
      setIsDeleting(false);
    }
  };

  // Handlers para reordenar fotos (Drag & Drop)
  const handleDragStart = (e, photoId) => {
    setDraggedPhotoId(photoId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDrop = async (e, targetPhotoId) => {
    e.preventDefault();
    if (!draggedPhotoId || draggedPhotoId === targetPhotoId) return;

    const draggedIdx = localPhotos.findIndex(p => p.id === draggedPhotoId);
    const targetIdx = localPhotos.findIndex(p => p.id === targetPhotoId);
    if (draggedIdx < 0 || targetIdx < 0) return;

    const newPhotos = [...localPhotos];
    const [draggedItem] = newPhotos.splice(draggedIdx, 1);
    newPhotos.splice(targetIdx, 0, draggedItem);
    
    setLocalPhotos(newPhotos);
    
    try {
      // O servidor torna principal a primeira foto da ordem
      await profileAPI.reorderPhotos(newPhotos.map(p => p.id));
      await loadProfile();
    } catch {
      toast.error('Erro ao reordenar fotos.');
      setLocalPhotos(profile.photos);
    }
    setDraggedPhotoId(null);
  };

  // Toque (celular): o arrastar do HTML não funciona no touch, então a foto
  // vira principal por botão. O servidor a coloca na primeira posição.
  const handleMakePrimary = async (photo) => {
    try {
      await profileAPI.updatePhoto(photo.id, { is_primary: true });
      await loadProfile();
      toast.success('Foto principal atualizada.');
    } catch {
      toast.error('Não foi possível trocar a foto principal.');
    }
  };

  // Handlers para legenda
  const handleSaveCaption = async (e) => {
    e?.preventDefault();
    if (!captionModalPhoto) return;
    try {
       await profileAPI.updatePhoto(captionModalPhoto.id, { caption: captionText });
       await loadProfile();
       setCaptionModalPhoto(null);
    } catch(err) {
       toast.error('Erro ao salvar legenda.');
    }
  };

  // Handlers para Prompt
  const handleSavePrompt = async (e) => {
    e?.preventDefault();
    if (!promptData.question || !promptData.answer) return;
    try {
      if (promptData.id) {
         await profileAPI.updatePrompt(promptData.id, { question: promptData.question, answer: promptData.answer });
      } else {
         await profileAPI.createPrompt({ question: promptData.question, answer: promptData.answer });
      }
      await loadProfile();
      setShowPromptModal(false);
    } catch (err) {
      toast.error('Erro ao salvar prompt. Lembre-se do limite de 3.');
    }
  };

  // Handlers para Data de Nascimento
  const calculateDobCooldown = () => {
     if (!user?.last_birth_date_change) return null;
     const lastChange = new Date(user.last_birth_date_change);
     const limitDate = new Date(lastChange.getTime() + 90 * 24 * 60 * 60 * 1000);
     if (new Date() < limitDate) {
        return limitDate;
     }
     return null;
  };
  
  const dobCooldown = calculateDobCooldown();

  const handleSaveDob = async (e) => {
     e?.preventDefault();
     
     const dob = new Date(dobText);
     const today = new Date();
     let age = today.getFullYear() - dob.getFullYear();
     const m = today.getMonth() - dob.getMonth();
     if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
         age--;
     }
     if (age < 18 || age > 99) {
       toast.error('Você deve ter entre 18 e 99 anos.');
       return;
     }
     
     setIsChangingDob(true);
     try {
       await profileAPI.updateDateOfBirth(dobText);
       window.location.reload();
     } catch (err) {
       toast.error(err.response?.data?.error || 'Erro ao alterar.');
     } finally {
       setIsChangingDob(false);
     }
  };


  const genderLabels = { M: 'Masculino', F: 'Feminino' };
  const lookingForLabels = { M: 'Homens', F: 'Mulheres', A: 'Todos' };

  const getChoiceLabel = (choices, val) => choices.find(c => c.value === val)?.label || null;

  const isSettings = section === 'settings';
  const photosCount = localPhotos?.length || 0;
  const promptsCount = profile?.prompts?.length || 0;
  const age = ageFromDob(user?.date_of_birth);

  // Abre a edição e leva o foco ao campo pedido
  const startEditInfo = (focusName = null) => {
    setIsEditingInfo(true);
    requestAnimationFrame(() => {
      const section = document.getElementById('profile-info');
      section?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (focusName) setTimeout(() => section?.querySelector(`[name="${focusName}"]`)?.focus({ preventScroll: true }), 50);
    });
  };
  const openNewPrompt = () => {
    setPromptData({ id: null, question: '', answer: '' });
    setShowPromptModal(true);
  };
  const pickPhoto = () => {
    document.getElementById('profile-photos')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    photoInputRef.current?.click();
  };

  // Mesma conta do anel da navegação
  const completeness = profileCompletion(profile) ?? 0;
  const missing = (n, one, many) => (n === 1 ? `falta ${one}` : `faltam ${n} ${many}`);
  const nextStep = (() => {
    if (!profile) return null;
    if (photosCount < 3) return { text: missing(3 - photosCount, 'uma foto', 'fotos'), action: pickPhoto };
    if (!profile.bio) return { text: 'falta sua bio', action: () => startEditInfo('bio') };
    if (promptsCount < 3) return { text: missing(3 - promptsCount, 'uma resposta', 'respostas'), action: openNewPrompt };
    if (!profile.job_title) return { text: 'falta sua profissão', action: () => startEditInfo('job_title') };
    if (!profile.height_cm) return { text: 'falta sua altura', action: () => startEditInfo('height_cm') };
    if (!profile.education) return { text: 'falta sua escolaridade', action: () => startEditInfo('education') };
    return null;
  })();

  // Cartão como os outros veem; durante a edição, já com o que está sendo digitado
  const previewProfile = useMemo(() => {
    if (!profile) return null;
    const edits = isEditingInfo ? Object.fromEntries(INFO_FIELDS.map((k) => [k, formData[k]])) : {};
    return { ...profile, ...edits, photos: localPhotos, age, is_verified: user?.is_verified };
  }, [profile, formData, isEditingInfo, localPhotos, age, user?.is_verified]);

  const labelClass = 'block text-sm font-semibold text-gray-400 mb-1.5';

  // Campo vazio vira convite para preencher, em vez de "—"
  const shown = (value, addLabel = 'Adicionar', focusName = null) => (value
    ? <p className="text-gray-100 text-[15px]">{value}</p>
    : (
      <button type="button" onClick={() => startEditInfo(focusName)} className="inline-flex items-center gap-1 text-sm font-semibold text-act-400 hover:text-act-300">
        <Plus className="w-3.5 h-3.5" /> {addLabel}
      </button>
    ));
  const field = (label, editor, value, focusName, addLabel) => (
    <div>
      <span className={labelClass}>{label}</span>
      {isEditingInfo ? editor : shown(value, addLabel, focusName)}
    </div>
  );
  const select = (name, options, label) => (
    <select name={name} value={formData[name] ?? ''} onChange={handleChange} aria-label={label} className="input-field text-base">
      <option value="">Selecione</option>{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
  const text = (name, label) => <input type="text" name={name} value={formData[name] ?? ''} onChange={handleChange} aria-label={label} className="input-field text-base" />;

  const filterChips = (values, options) => (values?.length
    ? values.map(val => <span key={val} className="px-3 py-1.5 rounded-full text-sm font-medium bg-surface-2 border border-line/15 text-gray-200">{options.find(o => o.value === val)?.label || val}</span>)
    : <p className="text-gray-400 text-sm">Sem filtro</p>);
  const filterPicker = (name, options) => options.filter(opt => opt.value !== 'prefer_not_to_say').map(opt => {
    const selected = (formData[name] || []).includes(opt.value);
    return (
      <button key={opt.value} type="button" aria-pressed={selected} onClick={() => handleMultiSelect(name, opt.value)} className={chipClass(selected)}>
        {opt.label}
      </button>
    );
  });

  const errorBox = profileError && (
    <p role="alert" className="mb-4 px-4 py-3 rounded-field bg-red-500/10 text-red-400 text-sm">{profileError}</p>
  );

  const primaryImage = profile?.photos?.length > 0
    ? (profile.photos.find(p => p.is_primary)?.image || profile.photos[0].image)
    : null;

  const profileContent = (
    <div className="space-y-5">
      {/* Cabeçalho: foto com o anel de perfil completo */}
      <div className="text-center pt-2">
        <div className="relative inline-block mb-4">
          <CompletionRing value={completeness}>
            <button
              type="button"
              className="w-full h-full bg-surface-2 flex items-center justify-center"
              onClick={() => setShowPreviewModal(true)}
              aria-label="Ver como os outros te veem"
            >
              {primaryImage ? <img src={primaryImage} alt="" className="w-full h-full object-cover" /> : <User className="w-12 h-12 text-gray-500" />}
            </button>
          </CompletionRing>
          <label className="absolute bottom-1 right-1 w-9 h-9 rounded-full bg-act-500 hover:bg-act-600 flex items-center justify-center cursor-pointer transition-colors border-2 border-canvas" aria-label="Adicionar foto">
            {isUploadingPhoto ? <Loader2 className="w-4 h-4 text-white animate-spin" /> : <Camera className="w-4 h-4 text-white" />}
            <input ref={photoInputRef} type="file" accept="image/*" className="sr-only" onChange={handlePhotoUpload} disabled={isUploadingPhoto} />
          </label>
        </div>
        <h1 className="text-[1.75rem] leading-tight font-heading text-gray-100">
          {profile?.display_name || 'Seu perfil'}{age ? <span className="tabular-nums">, {age}</span> : ''}
        </h1>
        {profile?.city && (
          <p className="flex items-center justify-center gap-1.5 text-gray-400 text-sm mt-1">
            <MapPin className="w-4 h-4" aria-hidden="true" />{[profile.city, profile.state].filter(Boolean).join(', ')}
          </p>
        )}

        {nextStep ? (
          <button
            type="button"
            onClick={nextStep.action}
            className="mt-3 inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-sm hover:bg-fg/5 transition-colors"
          >
            <span className="font-semibold text-gray-100 tabular-nums">{completeness}%</span>
            <span className="text-gray-400">completo ·</span>
            <span className="font-semibold text-act-400">{nextStep.text}</span>
            <ChevronRight className="w-4 h-4 text-act-400" aria-hidden="true" />
          </button>
        ) : profile && (
          <p className="mt-3 text-sm text-gray-400">Perfil completo</p>
        )}

        <div className="mt-3 lg:hidden">
          <button type="button" onClick={() => setShowPreviewModal(true)} className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full border border-line/20 text-gray-200 hover:bg-fg/5 transition-colors text-sm font-semibold">
            <Eye className="w-4 h-4" /> Ver como os outros te veem
          </button>
        </div>
      </div>

      {/* Fotos */}
      <SectionCard id="profile-photos" title="Fotos" subtitle={<><span className="tabular-nums">{photosCount} de 6</span> · a estrela marca a principal</>}>
        <div className="grid grid-cols-3 gap-2.5">
          {[...Array(6)].map((_, index) => {
            const photo = localPhotos?.[index];
            if (photo) {
              return (
                <div
                  key={photo.id}
                  draggable
                  onDragStart={(e) => handleDragStart(e, photo.id)}
                  onDragOver={handleDragOver}
                  onDrop={(e) => handleDrop(e, photo.id)}
                  onClick={() => setPhotoMenu(photo)}
                  className={`relative aspect-[4/5] rounded-field overflow-hidden border cursor-pointer ${draggedPhotoId === photo.id ? 'opacity-50 border-act-500' : 'border-line/15'}`}
                >
                  <img src={photo.image} alt="" className="w-full h-full object-cover pointer-events-none" />
                  {photo.is_primary && (
                    <span className="absolute top-1.5 left-1.5 w-7 h-7 rounded-full bg-act-500 flex items-center justify-center" title="Foto principal" aria-label="Foto principal">
                      <Star className="w-3.5 h-3.5 text-white fill-white" />
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setPhotoMenu(photo); }}
                    className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/55 flex items-center justify-center text-white hover:bg-black/75 transition-colors"
                    aria-label="Opções da foto"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                  {photo.caption && (
                    <div className="absolute bottom-0 inset-x-0 p-1.5 bg-black/65">
                      <p className="text-[11px] text-white/90 line-clamp-2 leading-tight">{photo.caption}</p>
                    </div>
                  )}
                </div>
              );
            }
            return (
              <label
                key={`empty-${index}`}
                onDragOver={handleDragOver}
                className="relative aspect-[4/5] rounded-field border-2 border-dashed border-line/20 hover:bg-fg/[0.03] hover:border-line/40 flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors"
              >
                {isUploadingPhoto ? <Loader2 className="w-5 h-5 text-gray-500 animate-spin" /> : (
                  <>
                    <Plus className="w-5 h-5 text-act-400" />
                    {index === photosCount && <span className="text-xs text-gray-400">Adicionar</span>}
                  </>
                )}
                <input type="file" accept="image/*" className="sr-only" onChange={handlePhotoUpload} disabled={isUploadingPhoto} />
              </label>
            );
          })}
        </div>
        <p className="text-xs text-gray-400 mt-3 hidden md:block">No computador, dá para arrastar as fotos para mudar a ordem.</p>
      </SectionCard>

      {/* Respostas */}
      <SectionCard title="Suas respostas" subtitle={<><span className="tabular-nums">{promptsCount} de 3</span> · puxam assunto no match</>}>
        <div className="space-y-3">
          {(profile?.prompts || []).map(prompt => {
            const edit = () => { setPromptData({ id: prompt.id, question: prompt.question, answer: prompt.answer }); setShowPromptModal(true); };
            return (
              <div
                key={prompt.id}
                role="button"
                tabIndex={0}
                className="bg-surface-2 border border-line/10 rounded-field p-4 pr-12 relative cursor-pointer hover:border-line/30 transition-colors"
                onClick={edit}
                onKeyDown={(e) => { if (e.key === 'Enter') edit(); }}
              >
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); setToDelete({ kind: 'prompt', id: prompt.id, question: prompt.question }); }}
                  className="absolute top-2.5 right-2.5 p-1.5 rounded-full text-gray-500 hover:text-red-400 hover:bg-red-500/10"
                  title="Excluir" aria-label="Excluir resposta"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <p className="text-sm font-semibold text-gray-400 mb-1">{prompt.question}</p>
                <p className="font-heading text-lg leading-snug text-gray-100">{prompt.answer}</p>
              </div>
            );
          })}
          {promptsCount < 3 && (
            <button
              type="button"
              onClick={openNewPrompt}
              className="w-full flex items-center justify-center gap-2 p-4 rounded-field border-2 border-dashed border-line/20 text-sm font-semibold text-act-400 hover:bg-fg/[0.03] hover:border-line/40 transition-colors"
            >
              <Plus className="w-4 h-4" /> Escolher uma pergunta
            </button>
          )}
        </div>
      </SectionCard>

      {/* Informações */}
      <SectionCard
        id="profile-info"
        title="Informações"
        subtitle="Aparecem no seu perfil"
        action={!isEditingInfo && <SectionAction icon={Pencil} onClick={() => startEditInfo()}>Editar</SectionAction>}
        bodyClassName="space-y-5"
      >
        {isEditingInfo && errorBox}
        <div>
          <span className={labelClass}>Nome</span>
          {isEditingInfo
            ? <input type="text" name="display_name" value={formData.display_name ?? ''} onChange={handleChange} aria-label="Nome" maxLength={50} className="input-field text-lg font-heading" />
            : <p className="font-heading text-lg text-gray-100">{profile?.display_name}</p>}
        </div>
        <div>
          <span className={labelClass}>Bio</span>
          {isEditingInfo
            ? <textarea name="bio" value={formData.bio ?? ''} onChange={handleChange} aria-label="Bio" className="input-field text-base resize-none h-24" maxLength={500} />
            : (profile?.bio ? <p className="text-gray-100 text-[15px] whitespace-pre-wrap">{profile.bio}</p> : shown(null, 'Escrever uma bio', 'bio'))}
        </div>
        <div className="grid grid-cols-2 gap-4">
          {field('Gênero', (
            <select name="gender" value={formData.gender ?? ''} onChange={handleChange} aria-label="Gênero" className="input-field text-base">
              <option value="">Selecione</option><option value="M">Masculino</option><option value="F">Feminino</option>
            </select>
          ), genderLabels[profile?.gender], 'gender')}
          {field('Interesse em', (
            <select name="looking_for" value={formData.looking_for ?? ''} onChange={handleChange} aria-label="Interesse em" className="input-field text-base">
              <option value="">Selecione</option><option value="M">Homens</option><option value="F">Mulheres</option><option value="A">Todos</option>
            </select>
          ), lookingForLabels[profile?.looking_for], 'looking_for')}
        </div>
        <div className="grid grid-cols-2 gap-4">
          {field('Altura (cm)', (
            <>
              <input type="number" inputMode="numeric" name="height_cm" value={formData.height_cm ?? ''} onChange={handleChange} aria-label="Altura em centímetros" className={`input-field text-base tabular-nums ${isHeightError ? '!border-red-500' : ''}`} />
              {isHeightError && <p className="text-red-400 text-xs mt-1">Use de 100 a 250 cm.</p>}
            </>
          ), profile?.height_cm ? <span className="tabular-nums">{profile.height_cm} cm</span> : null, 'height_cm')}
          {field('Filhos', select('children', childrenOptions, 'Filhos'), getChoiceLabel(childrenOptions, profile?.children), 'children')}
        </div>
        <div className="grid grid-cols-2 gap-4">
          {field('Religião', select('religion', religionOptions, 'Religião'), getChoiceLabel(religionOptions, profile?.religion), 'religion')}
          {field('Política', select('politics', politicsOptions, 'Política'), getChoiceLabel(politicsOptions, profile?.politics), 'politics')}
        </div>
        <div className="grid grid-cols-2 gap-4">
          {field('Escolaridade', select('education', educationOptions, 'Escolaridade'), getChoiceLabel(educationOptions, profile?.education), 'education')}
          {field('Faculdade', text('university', 'Faculdade'), profile?.university, 'university')}
        </div>
        <div className="grid grid-cols-2 gap-4">
          {field('Profissão', text('job_title', 'Profissão'), profile?.job_title, 'job_title')}
          {field('Empresa', text('company', 'Empresa'), profile?.company, 'company')}
        </div>
        <div className="grid grid-cols-2 gap-4">
          {field('Cidade', text('city', 'Cidade'), profile?.city, 'city')}
          {field('Estado', text('state', 'Estado'), profile?.state, 'state')}
        </div>

        {isEditingInfo && (
          <div className="pt-1 space-y-4">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <button type="button" onClick={handleGetLocation} disabled={isLocating} className="inline-flex items-center gap-2 text-sm font-semibold text-act-400 hover:text-act-300 disabled:opacity-60 transition-colors">
                {isLocating ? <Loader2 className="w-4 h-4 animate-spin" /> : <LocateFixed className="w-4 h-4" />} Usar minha localização
              </button>
              <button type="button" onClick={() => setShowPreviewModal(true)} className="lg:hidden inline-flex items-center gap-2 text-sm font-semibold text-gray-200 hover:text-gray-100 transition-colors">
                <Eye className="w-4 h-4" /> Ver como fica
              </button>
            </div>
            <div className="flex gap-3">
              <button type="button" onClick={handleCancelInfo} className="flex-1 btn-secondary text-sm"><span>Cancelar</span></button>
              <button type="button" onClick={handleSave} disabled={isSaving} className="flex-1 btn-primary text-sm">
                <span>{isSaving ? <Loader2 className="w-4 h-4 animate-spin" aria-label="Salvando" /> : 'Salvar'}</span>
              </button>
            </div>
          </div>
        )}
      </SectionCard>
    </div>
  );

  const securityRow = (icon, title, description, onClick, danger = false) => {
    const Icon = icon;
    return (
      <button type="button" onClick={onClick} className={`w-full flex items-center gap-3 px-2 py-3 -mx-2 rounded-field text-left transition-colors ${danger ? 'hover:bg-red-500/10' : 'hover:bg-fg/5'}`}>
        <Icon className={`w-5 h-5 flex-shrink-0 ${danger ? 'text-red-400' : 'text-gray-400'}`} aria-hidden="true" />
        <span className="flex-1 min-w-0">
          <span className={`block text-sm font-medium ${danger ? 'text-red-400' : 'text-gray-100'}`}>{title}</span>
          <span className="block text-sm text-gray-400">{description}</span>
        </span>
        <ChevronRight className="w-4 h-4 text-gray-500 flex-shrink-0" />
      </button>
    );
  };

  const settingsContent = (
    <div className="space-y-5">
      <div className="flex items-center gap-3 pt-1">
        <button
          type="button"
          onClick={() => navigate('/profile')}
          className="back-button-intercept w-10 h-10 rounded-full bg-surface-2 border border-line/15 flex items-center justify-center text-gray-300 hover:text-gray-100 transition-colors"
          aria-label="Voltar para o perfil"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-2xl font-semibold text-gray-100">Configurações</h1>
      </div>

      <SectionCard
        title="Preferências de busca"
        subtitle="Quem aparece no seu Explorar"
        action={!isEditingPreferences && <SectionAction icon={Pencil} onClick={() => setIsEditingPreferences(true)}>Editar</SectionAction>}
      >
        {errorBox}
        <div className="space-y-6">
          <div>
            <div className="flex justify-between items-center mb-1.5">
              <span className="text-sm font-semibold text-gray-400">Distância máxima</span>
              <span className="text-sm text-gray-100 font-semibold tabular-nums">{isEditingPreferences ? formData.max_distance_km : profile?.max_distance_km} km</span>
            </div>
            {isEditingPreferences ? (
              <RangeSlider name="max_distance_km" min="2" max="150" value={formData.max_distance_km} onChange={handleChange} />
            ) : (
              <div className="w-full bg-fg/10 rounded-full h-1.5 mt-2"><div className="bg-act-500 h-1.5 rounded-full" style={{ width: `${((profile?.max_distance_km || 0) / 150) * 100}%` }} /></div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <span className={labelClass}>Idade mínima</span>
              {isEditingPreferences ? <input type="number" inputMode="numeric" name="min_age_preference" min="18" max="99" value={formData.min_age_preference} onChange={handleChange} aria-label="Idade mínima" className="input-field text-base tabular-nums" /> : <p className="text-gray-100 text-[15px] tabular-nums">{profile?.min_age_preference || '18'} anos</p>}
            </div>
            <div>
              <span className={labelClass}>Idade máxima</span>
              {isEditingPreferences ? <input type="number" inputMode="numeric" name="max_age_preference" min="18" max="99" value={formData.max_age_preference} onChange={handleChange} aria-label="Idade máxima" className="input-field text-base tabular-nums" /> : <p className="text-gray-100 text-[15px] tabular-nums">{profile?.max_age_preference || '99'} anos</p>}
            </div>
          </div>

          <div className="pt-4 border-t border-line/10">
            <h3 className="text-sm font-semibold text-gray-100 mb-1">Mais filtros</h3>
            <p className="text-sm text-gray-400 mb-4">Quem não preencheu o campo continua aparecendo. Se ninguém passar nos filtros, o Explorar avisa e mostra pessoas fora deles.</p>
            <div className="space-y-4">
              <div>
                <span className={labelClass}>Altura (cm)</span>
                {isEditingPreferences ? (
                  <div className="grid grid-cols-2 gap-4">
                    <input type="number" inputMode="numeric" name="filter_min_height" placeholder="Mínima" aria-label="Altura mínima" value={formData.filter_min_height} onChange={handleChange} className="input-field text-base tabular-nums" />
                    <input type="number" inputMode="numeric" name="filter_max_height" placeholder="Máxima" aria-label="Altura máxima" value={formData.filter_max_height} onChange={handleChange} className="input-field text-base tabular-nums" />
                  </div>
                ) : (
                  <p className={`text-[15px] tabular-nums ${profile?.filter_min_height || profile?.filter_max_height ? 'text-gray-100' : 'text-gray-400'}`}>
                    {profile?.filter_min_height || profile?.filter_max_height
                      ? `${profile?.filter_min_height || '—'} a ${profile?.filter_max_height || '—'} cm`
                      : 'Sem filtro'}
                  </p>
                )}
              </div>
              <div>
                <span className={labelClass}>Escolaridade</span>
                <div className="flex flex-wrap gap-2">
                  {isEditingPreferences ? filterPicker('filter_education', educationOptions) : filterChips(profile?.filter_education, educationOptions)}
                </div>
              </div>
              <div>
                <span className={labelClass}>Religião</span>
                <div className="flex flex-wrap gap-2">
                  {isEditingPreferences ? filterPicker('filter_religion', religionOptions) : filterChips(profile?.filter_religion, religionOptions)}
                </div>
              </div>
              <div>
                <span className={labelClass}>Política</span>
                <div className="flex flex-wrap gap-2">
                  {isEditingPreferences ? filterPicker('filter_politics', politicsOptions) : filterChips(profile?.filter_politics, politicsOptions)}
                </div>
              </div>
            </div>
          </div>

          {isEditingPreferences && (
            <div className="flex gap-3 pt-4 border-t border-line/10">
              <button type="button" onClick={handleCancelPreferences} className="flex-1 btn-secondary text-sm"><span>Cancelar</span></button>
              <button type="button" onClick={handleSave} disabled={isSaving} className="flex-1 btn-primary text-sm">
                <span>{isSaving ? <Loader2 className="w-4 h-4 animate-spin" aria-label="Salvando" /> : 'Salvar'}</span>
              </button>
            </div>
          )}
        </div>
      </SectionCard>

      <SectionCard title="Aparência" subtitle="Claro, escuro ou o do sistema" action={<ThemeToggle />} />

      <TrustCard />
      <PrivacyCard />

      <SectionCard title="Conta" subtitle="Dados de acesso" bodyClassName="space-y-1">
        {securityRow(CalendarClock, 'Data de nascimento', 'Alterar sua idade', () => setShowDobModal(true))}
        {securityRow(Lock, 'Alterar senha', 'Os outros aparelhos são desconectados', () => setShowPasswordModal(true))}
        {securityRow(Trash2, 'Excluir conta', 'Apaga tudo, sem volta', () => setShowDeleteModal(true), true)}
      </SectionCard>

      <button type="button" onClick={logout} className="w-full min-h-[48px] rounded-full border border-red-500/25 text-red-400 text-sm font-semibold hover:bg-red-500/10 transition-colors flex items-center justify-center gap-2">
        <LogOut className="w-4 h-4" /> Sair
      </button>
    </div>
  );

  const settingsButton = (
    <button
      type="button"
      onClick={() => navigate('/profile/settings')}
      className="w-10 h-10 rounded-full bg-surface-2 border border-line/15 flex items-center justify-center text-gray-300 hover:text-gray-100 transition-colors"
      aria-label="Configurações"
      title="Configurações"
    >
      <Settings className="w-5 h-5" />
    </button>
  );

  const closeDelete = () => { setShowDeleteModal(false); setDeletePassword(''); };

  return (
    <AppLayout headerAction={isSettings ? null : settingsButton} width={isSettings ? 'narrow' : 'wide'}>
      <div className="px-4 sm:px-6 py-6" style={{ paddingBottom: 'calc(var(--sab) + 2.5rem)' }}>
        {isSettings ? (
          <div className="max-w-lg mx-auto">{settingsContent}</div>
        ) : (
          <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-10 lg:items-start">
            <div className="max-w-lg w-full mx-auto">{profileContent}</div>
            {/* Computador: o cartão fica ao lado e acompanha a edição */}
            {previewProfile && (
              <aside className="hidden lg:block sticky top-6">
                <LivePreview
                  profile={previewProfile}
                  label="Assim os outros veem você"
                  note={isEditingInfo ? 'Atualiza enquanto você edita' : null}
                  frameClassName="max-h-[calc(100dvh-7rem)]"
                />
              </aside>
            )}
          </div>
        )}
      </div>

      {/* Opções da foto */}
      <Sheet open={!!photoMenu} onClose={() => setPhotoMenu(null)} maxWidth={420}>
        {menuPhoto && (
          <div className="pb-1">
            <div className="flex items-center gap-3 py-2 mb-1">
              <img src={menuPhoto.image} alt="" className="w-12 h-14 rounded-lg object-cover" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-100">{menuPhoto.is_primary ? 'Foto principal' : 'Foto'}</p>
                <p className="text-sm text-gray-400 truncate">{menuPhoto.caption || 'Sem legenda'}</p>
              </div>
            </div>
            {!menuPhoto.is_primary && (
              <MenuItem icon={Star} onClick={() => { handleMakePrimary(menuPhoto); setPhotoMenu(null); }}>Usar como foto principal</MenuItem>
            )}
            <MenuItem icon={MessageSquareQuote} onClick={() => { setCaptionModalPhoto(menuPhoto); setCaptionText(menuPhoto.caption || ''); setPhotoMenu(null); }}>
              {menuPhoto.caption ? 'Editar legenda' : 'Adicionar legenda'}
            </MenuItem>
            <MenuItem icon={Trash2} danger onClick={() => { setToDelete({ kind: 'photo', id: menuPhoto.id, image: menuPhoto.image }); setPhotoMenu(null); }}>
              Excluir foto
            </MenuItem>
          </div>
        )}
      </Sheet>

      {/* Confirmar exclusão de foto ou resposta */}
      <Sheet
        open={!!toDelete}
        onClose={() => { if (!isRemovingItem) setToDelete(null); }}
        title={toDelete?.kind === 'prompt' ? 'Excluir esta resposta?' : 'Excluir esta foto?'}
        maxWidth={420}
        footer={(
          <div className="flex gap-3">
            <button type="button" onClick={() => setToDelete(null)} disabled={isRemovingItem} className="btn-secondary flex-1 !py-3">
              <span>Cancelar</span>
            </button>
            <button
              type="button"
              onClick={confirmDelete}
              disabled={isRemovingItem}
              className="flex-1 min-h-[48px] py-3 rounded-full bg-act-500 text-white font-semibold hover:bg-act-600 transition-colors disabled:opacity-60 flex items-center justify-center"
            >
              {isRemovingItem ? <Loader2 className="w-5 h-5 animate-spin" aria-label="Excluindo" /> : 'Excluir'}
            </button>
          </div>
        )}
      >
        {toDelete && (
          <div className="flex items-center gap-3 pb-1">
            {toDelete.image && <img src={toDelete.image} alt="" className="w-14 h-16 rounded-lg object-cover flex-shrink-0" />}
            <p className="text-gray-300">
              {toDelete.kind === 'photo'
                ? 'Ela sai do seu perfil na hora. Não dá para desfazer.'
                : <>A resposta para <span className="text-gray-100 font-semibold">“{toDelete.question}”</span> sai do seu perfil.</>}
            </p>
          </div>
        )}
      </Sheet>

      {/* Foto nova: prévia e legenda antes de enviar */}
      <Sheet
        open={!!uploadPreview}
        onClose={() => setUploadPreview(null)}
        title="Nova foto"
        maxWidth={420}
        footer={(
          <button type="button" onClick={confirmUpload} disabled={isUploadingPhoto} className="w-full btn-primary">
            {isUploadingPhoto ? <Loader2 className="w-5 h-5 animate-spin" aria-label="Enviando" /> : 'Salvar foto'}
          </button>
        )}
      >
        {pendingUpload && (
          <div className="space-y-4">
            <div className="relative w-full max-w-[280px] mx-auto aspect-[4/5] bg-surface-2 rounded-field overflow-hidden">
              <img src={pendingUpload.previewUrl} className="w-full h-full object-cover" alt="Prévia da foto" />
            </div>
            <div>
              <label htmlFor="upload-caption" className={labelClass}>Legenda (opcional)</label>
              <textarea
                id="upload-caption"
                placeholder="Escreva uma legenda..."
                className="input-field w-full text-base resize-none h-20"
                value={pendingUpload.caption}
                onChange={e => uploadPreview && setUploadPreview({ ...uploadPreview, caption: e.target.value })}
                maxLength={150}
              />
            </div>
          </div>
        )}
      </Sheet>

      <Sheet
        open={showPasswordModal}
        onClose={() => setShowPasswordModal(false)}
        title="Alterar senha"
        maxWidth={420}
        footer={(
          <button type="submit" form="change-password-form" disabled={isChangingPassword} className="w-full btn-primary">
            {isChangingPassword ? <Loader2 className="w-5 h-5 animate-spin" aria-label="Salvando" /> : 'Confirmar'}
          </button>
        )}
      >
        <form id="change-password-form" onSubmit={handleChangePassword} className="space-y-4 pb-1">
          <input type="password" placeholder="Senha atual" aria-label="Senha atual" required autoComplete="current-password" className="input-field w-full text-base" value={passwordData.current_password} onChange={e => setPasswordData({ ...passwordData, current_password: e.target.value })} />
          <input type="password" placeholder="Nova senha" aria-label="Nova senha" required autoComplete="new-password" className="input-field w-full text-base" value={passwordData.new_password} onChange={e => setPasswordData({ ...passwordData, new_password: e.target.value })} />
          <p className="text-sm text-gray-400">Ao trocar a senha, os outros aparelhos são desconectados.</p>
        </form>
      </Sheet>

      <Sheet
        open={showDeleteModal}
        onClose={closeDelete}
        title="Excluir conta?"
        maxWidth={420}
        footer={(
          <div className="flex gap-3">
            <button type="button" onClick={closeDelete} className="btn-secondary flex-1"><span>Cancelar</span></button>
            <button type="submit" form="delete-account-form" disabled={isDeleting || !deletePassword} className="flex-1 min-h-[48px] rounded-full bg-red-600 text-white font-semibold hover:bg-red-500 transition-colors flex items-center justify-center disabled:opacity-50">
              {isDeleting ? <Loader2 className="w-5 h-5 animate-spin" aria-label="Excluindo" /> : 'Excluir'}
            </button>
          </div>
        )}
      >
        <p className="text-gray-300 text-sm mb-4">Esta ação é <strong>permanente</strong>. Seu perfil, fotos, match e conversas serão apagados.</p>
        <form id="delete-account-form" onSubmit={handleDeleteAccount} className="pb-1">
          <input
            type="password"
            placeholder="Digite sua senha para confirmar"
            aria-label="Senha"
            className="input-field w-full text-base"
            value={deletePassword}
            onChange={(e) => setDeletePassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </form>
      </Sheet>

      {showPreviewModal && previewProfile && (
        <ProfilePreviewModal
          profile={previewProfile}
          onClose={() => setShowPreviewModal(false)}
          title="Assim os outros veem você"
        />
      )}

      <Sheet
        open={!!captionModalPhoto}
        onClose={() => setCaptionModalPhoto(null)}
        title="Legenda da foto"
        maxWidth={420}
        footer={<button type="submit" form="caption-form" className="w-full btn-primary">Salvar</button>}
      >
        <form id="caption-form" onSubmit={handleSaveCaption} className="pb-1">
          <textarea placeholder="Escreva uma legenda..." aria-label="Legenda" className="input-field w-full text-base resize-none h-24" value={captionText} onChange={e => setCaptionText(e.target.value)} maxLength={150} />
        </form>
      </Sheet>

      <Sheet
        open={showPromptModal}
        onClose={() => setShowPromptModal(false)}
        title={promptData.id ? 'Editar resposta' : 'Escolher uma pergunta'}
        maxWidth={480}
        footer={<button type="submit" form="prompt-form" disabled={!promptData.question || !promptData.answer} className="w-full btn-primary disabled:opacity-40">Salvar</button>}
      >
        <form id="prompt-form" onSubmit={handleSavePrompt} className="space-y-4 pb-1">
          <div>
            <label htmlFor="prompt-question" className={labelClass}>Pergunta</label>
            <select
              id="prompt-question"
              className="input-field w-full text-base"
              value={promptData.question}
              onChange={e => setPromptData({ ...promptData, question: e.target.value })}
              required
            >
              <option value="">Selecione uma pergunta</option>
              {PROMPTS_LIST.map((q) => (
                <option key={q} value={q}>{q}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="prompt-answer" className={labelClass}>Resposta</label>
            <textarea
              id="prompt-answer"
              placeholder="Sua resposta..."
              className="input-field w-full font-heading text-lg leading-snug resize-none h-28"
              value={promptData.answer}
              onChange={e => setPromptData({ ...promptData, answer: e.target.value })}
              maxLength={500}
              required
            />
          </div>
        </form>
      </Sheet>

      <Sheet
        open={showDobModal}
        onClose={() => setShowDobModal(false)}
        title="Data de nascimento"
        maxWidth={420}
        footer={dobCooldown
          ? <button type="button" onClick={() => setShowDobModal(false)} className="w-full btn-secondary"><span>Voltar</span></button>
          : (
            <button type="submit" form="dob-form" disabled={isChangingDob} className="w-full btn-primary">
              {isChangingDob ? <Loader2 className="w-5 h-5 animate-spin" aria-label="Salvando" /> : 'Confirmar'}
            </button>
          )}
      >
        {dobCooldown ? (
          <div className="pb-1">
            <p className="text-sm text-gray-300 mb-2">Você alterou sua data de nascimento recentemente.</p>
            <p className="text-sm font-semibold text-gray-100">
              Dá para alterar de novo a partir de <span className="tabular-nums">{dobCooldown.toLocaleDateString('pt-BR')}</span>.
            </p>
          </div>
        ) : (
          <form id="dob-form" onSubmit={handleSaveDob} className="space-y-4 pb-1">
            <p className="text-sm text-gray-400">Por segurança, a data de nascimento só pode ser alterada uma vez a cada 3 meses.</p>
            <input
              type="date"
              required
              aria-label="Data de nascimento"
              className="input-field w-full text-base tabular-nums"
              value={dobText}
              onChange={e => setDobText(e.target.value)}
              min={new Date(new Date().setFullYear(new Date().getFullYear() - 99)).toISOString().split('T')[0]}
              max={new Date(new Date().setFullYear(new Date().getFullYear() - 18)).toISOString().split('T')[0]}
            />
          </form>
        )}
      </Sheet>
    </AppLayout>
  );
}

function MenuItem({ icon: Icon, danger = false, children, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-3 py-3.5 rounded-field text-left text-sm font-medium transition-colors ${danger ? 'text-red-400 hover:bg-red-500/10' : 'text-gray-200 hover:bg-fg/5'}`}
    >
      <Icon className="w-5 h-5 flex-shrink-0" /> {children}
    </button>
  );
}
