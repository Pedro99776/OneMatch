import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  User, Camera, LogOut, Loader2, Trash2, MapPin, Pencil, Lock, AlertTriangle, X, LocateFixed, MessageSquareQuote,
  Eye, Plus, CalendarClock, Star, Settings, ArrowLeft, ChevronRight, MoreHorizontal, SlidersHorizontal, Palette,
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
import Portal from '../components/Portal';
import SectionCard, { SectionAction } from '../components/ui/SectionCard';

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

  const handleDeletePhoto = async (photoId) => {
    try {
      await profileAPI.deletePhoto(photoId);
      await loadProfile();
    } catch (err) {
      toast.error('Erro ao excluir a foto.');
    }
  };

  const handleDeletePrompt = async (promptId) => {
    try {
      await profileAPI.deletePrompt(promptId);
      await loadProfile();
    } catch (err) {
      toast.error('Erro ao excluir prompt.');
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

  const startEditInfo = () => {
    setIsEditingInfo(true);
    requestAnimationFrame(() => document.getElementById('profile-info')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const openNewPrompt = () => {
    setPromptData({ id: null, question: '', answer: '' });
    setShowPromptModal(true);
  };

  // Campo vazio vira convite para preencher, em vez de "—"
  const shown = (value, addLabel = 'Adicionar') => (value
    ? <p className="text-gray-100 text-sm">{value}</p>
    : (
      <button type="button" onClick={startEditInfo} className="inline-flex items-center gap-1 text-sm font-medium text-purple-400 hover:text-purple-300">
        <Plus className="w-3.5 h-3.5" /> {addLabel}
      </button>
    ));
  const field = (label, editor, value, addLabel) => (
    <div>
      <label className="block text-xs font-medium text-gray-500 uppercase tracking-wider mb-1.5">{label}</label>
      {isEditingInfo ? editor : shown(value, addLabel)}
    </div>
  );
  const select = (name, options) => (
    <select name={name} value={formData[name]} onChange={handleChange} className="input-field text-sm">
      <option value="">Selecione</option>{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
  const text = (name) => <input type="text" name={name} value={formData[name]} onChange={handleChange} className="input-field text-sm" />;

  const checklist = [
    { done: photosCount >= 3, label: 'Adicionar pelo menos 3 fotos', action: () => document.getElementById('profile-photos')?.scrollIntoView({ behavior: 'smooth' }) },
    { done: !!profile?.bio, label: 'Escrever sua bio', action: startEditInfo },
    { done: promptsCount >= 3, label: 'Responder 3 perguntas', action: openNewPrompt },
    { done: !!profile?.job_title, label: 'Contar sua profissão', action: startEditInfo },
    { done: !!profile?.height_cm, label: 'Informar sua altura', action: startEditInfo },
    { done: !!profile?.education, label: 'Informar sua escolaridade', action: startEditInfo },
  ];
  const doneCount = checklist.filter(c => c.done).length;
  const completeness = Math.round((doneCount / checklist.length) * 100);
  const nextSteps = checklist.filter(c => !c.done).slice(0, 3);

  const filterChips = (values, options) => (values?.length
    ? values.map(val => <span key={val} className="px-3 py-1.5 rounded-full text-xs font-medium bg-purple-500/15 border border-purple-500/40 text-purple-300">{options.find(o => o.value === val)?.label || val}</span>)
    : <p className="text-gray-400 text-sm">Sem filtro</p>);
  const filterPicker = (name, options) => options.filter(opt => opt.value !== 'prefer_not_to_say').map(opt => (
    <button
      key={opt.value}
      type="button"
      onClick={() => handleMultiSelect(name, opt.value)}
      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
        (formData[name] || []).includes(opt.value)
          ? 'bg-purple-500/20 border-purple-500 text-purple-300'
          : 'bg-transparent border-line/30 text-gray-400 hover:border-purple-400'
      }`}
    >
      {opt.label}
    </button>
  ));

  const profileContent = (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="text-center pt-2">
        <div className="relative inline-block mb-4">
          <button
            type="button"
            className="block w-28 h-28 rounded-full gradient-bg p-0.5"
            onClick={() => setShowPreviewModal(true)}
            aria-label="Ver como os outros te veem"
          >
            <span className="w-full h-full rounded-full bg-surface-2 flex items-center justify-center overflow-hidden">
              {profile?.photos?.length > 0 ? (
                <img src={profile.photos.find(p => p.is_primary)?.image || profile.photos[0].image} alt="" className="w-full h-full object-cover" />
              ) : <User className="w-12 h-12 text-gray-500" />}
            </span>
          </button>
          <label className="absolute bottom-0 right-0 w-9 h-9 rounded-full gradient-bg flex items-center justify-center cursor-pointer hover:scale-110 transition-transform border-2 border-canvas" aria-label="Adicionar foto">
            {isUploadingPhoto ? <Loader2 className="w-4 h-4 text-white animate-spin" /> : <Camera className="w-4 h-4 text-white" />}
            <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} disabled={isUploadingPhoto} />
          </label>
        </div>
        <h1 className="text-2xl font-bold font-heading text-gray-100">
          {profile?.display_name || 'Seu perfil'}{age ? `, ${age}` : ''}
        </h1>
        {profile?.city && (
          <div className="flex items-center justify-center gap-1.5 text-gray-400 text-sm mt-1">
            <MapPin className="w-4 h-4" /><span>{[profile.city, profile.state].filter(Boolean).join(', ')}</span>
          </div>
        )}
        <button onClick={() => setShowPreviewModal(true)} className="mx-auto mt-4 flex items-center justify-center gap-2 px-4 py-2 rounded-full border border-purple-500/30 text-purple-400 hover:bg-purple-500/10 transition-colors text-sm font-medium">
          <Eye className="w-4 h-4" /> Ver como os outros te veem
        </button>
      </div>

      {/* Perfil completo */}
      {completeness < 100 && (
        <div className="rounded-2xl border border-line/20 bg-purple-500/5 p-5">
          <div className="flex items-center justify-between mb-2">
            <p className="text-sm font-semibold text-gray-100">Seu perfil está {completeness}% completo</p>
            <span className="text-xs text-gray-500">{doneCount}/{checklist.length}</span>
          </div>
          <div className="h-2 rounded-full bg-fg/10 overflow-hidden mb-3">
            <div className="h-full gradient-bg rounded-full transition-all" style={{ width: `${completeness}%` }} />
          </div>
          <p className="text-xs text-gray-400 mb-3">Perfis completos recebem mais curtidas. Próximos passos:</p>
          <div className="flex flex-wrap gap-2">
            {nextSteps.map(step => (
              <button key={step.label} type="button" onClick={step.action} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium bg-surface border border-line/20 text-gray-200 hover:border-purple-400 transition-colors">
                <Plus className="w-3 h-3 text-purple-400" /> {step.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Fotos */}
      <SectionCard id="profile-photos" icon={Camera} title="Fotos" subtitle={`${photosCount} de 6 · a estrela marca a principal`}>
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
                  className={`relative aspect-[4/5] rounded-xl overflow-hidden border cursor-pointer ${draggedPhotoId === photo.id ? 'opacity-50 border-purple-500' : 'border-line/15'}`}
                >
                  <img src={photo.image} alt="" className="w-full h-full object-cover pointer-events-none" />
                  {photo.is_primary && (
                    <span className="absolute top-1.5 left-1.5 w-8 h-8 rounded-full gradient-bg flex items-center justify-center shadow" title="Foto principal" aria-label="Foto principal">
                      <Star className="w-4 h-4 text-white fill-white" />
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setPhotoMenu(photo); }}
                    className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/55 backdrop-blur-sm flex items-center justify-center text-white hover:bg-black/75 transition-colors"
                    aria-label="Opções da foto"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                  {photo.caption && (
                    <div className="absolute bottom-0 inset-x-0 p-1.5 bg-black/65 backdrop-blur-sm">
                      <p className="text-[10px] text-white/90 line-clamp-2 leading-tight">{photo.caption}</p>
                    </div>
                  )}
                </div>
              );
            }
            return (
              <label
                key={`empty-${index}`}
                onDragOver={handleDragOver}
                className="relative aspect-[4/5] rounded-xl border-2 border-dashed border-line/25 bg-fg/[0.03] hover:bg-purple-500/5 hover:border-purple-400/50 flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors"
              >
                {isUploadingPhoto ? <Loader2 className="w-5 h-5 text-gray-500 animate-spin" /> : (
                  <>
                    <Plus className="w-5 h-5 text-purple-400" />
                    {index === photosCount && <span className="text-[11px] text-gray-500">Adicionar</span>}
                  </>
                )}
                <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} disabled={isUploadingPhoto} />
              </label>
            );
          })}
        </div>
        <p className="text-xs text-gray-500 mt-3 hidden md:block">No computador, dá para arrastar as fotos para mudar a ordem.</p>
      </SectionCard>

      {/* Perguntas */}
      <SectionCard icon={MessageSquareQuote} tone="pink" title="Perguntas" subtitle={`${promptsCount} de 3 · puxam assunto no match`}>
        <div className="space-y-3">
          {(profile?.prompts || []).map(prompt => (
            <div
              key={prompt.id}
              className="bg-surface-2 border border-line/15 rounded-xl p-4 pr-12 relative cursor-pointer hover:border-purple-500/40 transition-colors"
              onClick={() => { setPromptData({ id: prompt.id, question: prompt.question, answer: prompt.answer }); setShowPromptModal(true); }}
            >
              <button
                onClick={(e) => { e.stopPropagation(); if (window.confirm('Excluir esta resposta?')) handleDeletePrompt(prompt.id); }}
                className="absolute top-2.5 right-2.5 p-1.5 rounded-full text-gray-500 hover:text-red-400 hover:bg-red-500/10"
                title="Excluir" aria-label="Excluir resposta"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <div className="text-xs font-semibold text-purple-400 mb-1">{prompt.question}</div>
              <div className="text-sm text-gray-200">{prompt.answer}</div>
            </div>
          ))}
          {promptsCount < 3 && (
            <button
              type="button"
              onClick={openNewPrompt}
              className="w-full flex items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed border-line/25 text-sm font-medium text-purple-400 hover:bg-purple-500/5 hover:border-purple-400/50 transition-colors"
            >
              <Plus className="w-4 h-4" /> Escolher uma pergunta
            </button>
          )}
        </div>
      </SectionCard>

      {/* Informações */}
      <SectionCard
        id="profile-info"
        icon={User}
        title="Informações"
        subtitle="Aparecem no seu perfil"
        action={!isEditingInfo && <SectionAction icon={Pencil} onClick={() => setIsEditingInfo(true)}>Editar</SectionAction>}
        bodyClassName="space-y-5"
      >
        {field('Nome', text('display_name'), profile?.display_name)}
        <div>
          <label className="block text-xs font-medium text-gray-500 uppercase tracking-wider mb-1.5">Bio</label>
          {isEditingInfo
            ? <textarea name="bio" value={formData.bio} onChange={handleChange} className="input-field text-sm resize-none h-24" maxLength={500} />
            : (profile?.bio ? <p className="text-gray-200 text-sm whitespace-pre-wrap">{profile.bio}</p> : shown(null, 'Escrever uma bio'))}
        </div>
        <div className="grid grid-cols-2 gap-4">
          {field('Gênero', (
            <select name="gender" value={formData.gender} onChange={handleChange} className="input-field text-sm">
              <option value="">Selecione</option><option value="M">Masculino</option><option value="F">Feminino</option>
            </select>
          ), genderLabels[profile?.gender])}
          {field('Interesse em', (
            <select name="looking_for" value={formData.looking_for} onChange={handleChange} className="input-field text-sm">
              <option value="">Selecione</option><option value="M">Homens</option><option value="F">Mulheres</option><option value="A">Todos</option>
            </select>
          ), lookingForLabels[profile?.looking_for])}
        </div>
        <div className="grid grid-cols-2 gap-4">
          {field('Altura (cm)', (
            <>
              <input type="number" name="height_cm" value={formData.height_cm} onChange={handleChange} className={`input-field text-sm ${isHeightError ? 'border-red-500' : ''}`} />
              {isHeightError && <p className="text-red-500 text-xs mt-1">Inválido (100 a 250 cm).</p>}
            </>
          ), profile?.height_cm ? `${profile.height_cm} cm` : null)}
          {field('Filhos', select('children', childrenOptions), getChoiceLabel(childrenOptions, profile?.children))}
        </div>
        <div className="grid grid-cols-2 gap-4">
          {field('Religião', select('religion', religionOptions), getChoiceLabel(religionOptions, profile?.religion))}
          {field('Política', select('politics', politicsOptions), getChoiceLabel(politicsOptions, profile?.politics))}
        </div>
        <div className="grid grid-cols-2 gap-4">
          {field('Escolaridade', select('education', educationOptions), getChoiceLabel(educationOptions, profile?.education))}
          {field('Universidade', text('university'), profile?.university)}
        </div>
        <div className="grid grid-cols-2 gap-4">
          {field('Profissão', text('job_title'), profile?.job_title)}
          {field('Empresa', text('company'), profile?.company)}
        </div>
        <div className="grid grid-cols-2 gap-4">
          {field('Cidade', text('city'), profile?.city)}
          {field('Estado', text('state'), profile?.state)}
        </div>

        {isEditingInfo && (
          <div className="pt-1">
            <button type="button" onClick={handleGetLocation} disabled={isLocating} className="w-full flex items-center justify-center gap-2 py-3 mb-4 rounded-xl border border-purple-500/30 text-purple-400 hover:bg-purple-500/10 text-sm font-medium transition-colors">
              {isLocating ? <Loader2 className="w-4 h-4 animate-spin" /> : <LocateFixed className="w-4 h-4" />} Atualizar localização
            </button>
            <div className="flex gap-3">
              <button type="button" onClick={handleCancelInfo} className="flex-1 btn-secondary !py-3 text-sm"><span>Cancelar</span></button>
              <button type="button" onClick={handleSave} disabled={isSaving} className="flex-1 btn-primary !py-3 text-sm flex justify-center">
                <span>{isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Salvar'}</span>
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
      <button type="button" onClick={onClick} className={`w-full flex items-center gap-3 p-3 -mx-1 rounded-xl text-left transition-colors ${danger ? 'hover:bg-red-500/10' : 'hover:bg-fg/5'}`}>
        <span className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${danger ? 'bg-red-500/10' : 'bg-purple-500/10'}`}>
          <Icon className={`w-5 h-5 ${danger ? 'text-red-400' : 'text-purple-400'}`} />
        </span>
        <span className="flex-1 min-w-0">
          <span className={`block text-sm font-medium ${danger ? 'text-red-400' : 'text-gray-200'}`}>{title}</span>
          <span className={`block text-xs ${danger ? 'text-red-400/70' : 'text-gray-500'}`}>{description}</span>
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
          className="back-button-intercept w-10 h-10 rounded-full bg-surface-2 border border-line/20 flex items-center justify-center text-gray-300 hover:text-gray-100 transition-colors"
          aria-label="Voltar para o perfil"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-2xl font-bold font-heading text-gray-100">Configurações</h1>
      </div>

      <SectionCard
        icon={SlidersHorizontal}
        tone="pink"
        title="Preferências de busca"
        subtitle="Quem aparece no seu feed"
        action={!isEditingPreferences && <SectionAction icon={Pencil} onClick={() => setIsEditingPreferences(true)}>Editar</SectionAction>}
      >
        {profileError && <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm">{profileError}</div>}
        <div className="space-y-6">
          <div>
            <div className="flex justify-between items-center mb-1.5">
              <label className="block text-xs font-medium text-gray-500 uppercase tracking-wider">Distância máxima</label>
              <span className="text-xs text-purple-400 font-medium">{isEditingPreferences ? formData.max_distance_km : profile?.max_distance_km} km</span>
            </div>
            {isEditingPreferences ? (
              <RangeSlider name="max_distance_km" min="2" max="150" value={formData.max_distance_km} onChange={handleChange} />
            ) : (
              <div className="w-full bg-fg/10 rounded-full h-2 mt-2"><div className="gradient-bg h-2 rounded-full" style={{ width: `${((profile?.max_distance_km || 0) / 150) * 100}%` }} /></div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-500 uppercase tracking-wider mb-1.5">Idade mínima</label>
              {isEditingPreferences ? <input type="number" name="min_age_preference" min="18" max="99" value={formData.min_age_preference} onChange={handleChange} className="input-field text-sm" /> : <p className="text-gray-100 text-sm">{profile?.min_age_preference || '18'} anos</p>}
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 uppercase tracking-wider mb-1.5">Idade máxima</label>
              {isEditingPreferences ? <input type="number" name="max_age_preference" min="18" max="99" value={formData.max_age_preference} onChange={handleChange} className="input-field text-sm" /> : <p className="text-gray-100 text-sm">{profile?.max_age_preference || '99'} anos</p>}
            </div>
          </div>

          <div className="pt-4 border-t border-line/10">
            <h3 className="text-sm font-semibold text-gray-100 mb-1">Filtros avançados</h3>
            <p className="text-xs text-gray-500 mb-4">Quem não preencheu o campo continua aparecendo. Se ninguém passar nos filtros, o feed avisa e mostra pessoas fora deles.</p>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-500 uppercase tracking-wider mb-2">Altura (cm)</label>
                {isEditingPreferences ? (
                  <div className="grid grid-cols-2 gap-4">
                    <input type="number" name="filter_min_height" placeholder="Mínima" value={formData.filter_min_height} onChange={handleChange} className="input-field text-sm" />
                    <input type="number" name="filter_max_height" placeholder="Máxima" value={formData.filter_max_height} onChange={handleChange} className="input-field text-sm" />
                  </div>
                ) : (
                  <p className={`text-sm ${profile?.filter_min_height || profile?.filter_max_height ? 'text-gray-100' : 'text-gray-400'}`}>
                    {profile?.filter_min_height || profile?.filter_max_height
                      ? `${profile?.filter_min_height || '—'} a ${profile?.filter_max_height || '—'} cm`
                      : 'Sem filtro'}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 uppercase tracking-wider mb-2">Escolaridade</label>
                <div className="flex flex-wrap gap-2">
                  {isEditingPreferences ? filterPicker('filter_education', educationOptions) : filterChips(profile?.filter_education, educationOptions)}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 uppercase tracking-wider mb-2">Religião</label>
                <div className="flex flex-wrap gap-2">
                  {isEditingPreferences ? filterPicker('filter_religion', religionOptions) : filterChips(profile?.filter_religion, religionOptions)}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 uppercase tracking-wider mb-2">Política</label>
                <div className="flex flex-wrap gap-2">
                  {isEditingPreferences ? filterPicker('filter_politics', politicsOptions) : filterChips(profile?.filter_politics, politicsOptions)}
                </div>
              </div>
            </div>
          </div>

          {isEditingPreferences && (
            <div className="flex gap-3 pt-4 border-t border-line/10">
              <button type="button" onClick={handleCancelPreferences} className="flex-1 btn-secondary !py-3 text-sm"><span>Cancelar</span></button>
              <button type="button" onClick={handleSave} disabled={isSaving} className="flex-1 btn-primary !py-3 text-sm flex justify-center">
                <span>{isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Salvar'}</span>
              </button>
            </div>
          )}
        </div>
      </SectionCard>

      <SectionCard icon={Palette} tone="sky" title="Aparência" subtitle="Tema claro ou escuro" action={<ThemeToggle />} />

      <TrustCard />
      <PrivacyCard />

      <SectionCard icon={Lock} tone="gray" title="Conta" subtitle="Dados de acesso" bodyClassName="space-y-1">
        {securityRow(CalendarClock, 'Data de nascimento', 'Alterar sua idade', () => setShowDobModal(true))}
        {securityRow(Lock, 'Alterar senha', 'Os outros aparelhos são desconectados', () => setShowPasswordModal(true))}
        {securityRow(Trash2, 'Excluir conta', 'Apaga tudo, sem volta', () => setShowDeleteModal(true), true)}
      </SectionCard>

      <button onClick={logout} className="w-full py-3.5 rounded-xl border border-red-500/20 text-red-400 text-sm font-medium hover:bg-red-500/10 transition-colors flex items-center justify-center gap-2">
        <LogOut className="w-4 h-4" /> Sair
      </button>
    </div>
  );

  const settingsButton = (
    <button
      type="button"
      onClick={() => navigate('/profile/settings')}
      className="w-10 h-10 rounded-full bg-surface-2 border border-line/30 flex items-center justify-center text-gray-300 hover:text-purple-400 transition-colors"
      aria-label="Configurações"
      title="Configurações"
    >
      <Settings className="w-5 h-5" />
    </button>
  );

  return (
    <AppLayout headerAction={isSettings ? null : settingsButton}>
      <div className="px-4 sm:px-6 py-6" style={{ paddingBottom: 'calc(var(--sab) + 2.5rem)' }}>
        <div className="max-w-lg mx-auto animate-fade-in-up">
          {isSettings ? settingsContent : profileContent}
        </div>
      </div>

      {photoMenu && (
        <Portal><div className="back-button-intercept fixed inset-0 z-[100] bg-black/60 flex items-end sm:items-center justify-center sm:p-6 animate-fade-in" onClick={() => setPhotoMenu(null)}>
          <div
            className="w-full sm:max-w-sm bg-surface-2 border border-line/15 rounded-t-3xl sm:rounded-2xl p-2 animate-fade-in-up"
            style={{ paddingBottom: 'calc(var(--sab) + 8px)' }}
            onClick={e => e.stopPropagation()}
            role="dialog"
            aria-label="Opções da foto"
          >
            <div className="w-10 h-1 rounded-full bg-fg/20 mx-auto mt-1 mb-2 sm:hidden" />
            <div className="flex items-center gap-3 px-3 py-2 mb-1">
              <img src={photoMenu.image} alt="" className="w-12 h-14 rounded-lg object-cover" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-100">{photoMenu.is_primary ? 'Foto principal' : 'Foto'}</p>
                <p className="text-xs text-gray-500 truncate">{photoMenu.caption || 'Sem legenda'}</p>
              </div>
            </div>
            {!photoMenu.is_primary && (
              <MenuItem icon={Star} onClick={() => { handleMakePrimary(photoMenu); setPhotoMenu(null); }}>Usar como foto principal</MenuItem>
            )}
            <MenuItem icon={MessageSquareQuote} onClick={() => { setCaptionModalPhoto(photoMenu); setCaptionText(photoMenu.caption || ''); setPhotoMenu(null); }}>
              {photoMenu.caption ? 'Editar legenda' : 'Adicionar legenda'}
            </MenuItem>
            <MenuItem icon={Trash2} danger onClick={() => { const id = photoMenu.id; setPhotoMenu(null); if (window.confirm('Excluir esta foto?')) handleDeletePhoto(id); }}>
              Excluir foto
            </MenuItem>
          </div>
        </div></Portal>
      )}

      {uploadPreview && (
        <Portal><div className="back-button-intercept fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-6" onClick={() => setUploadPreview(null)}>
          <div className="glass-strong rounded-2xl p-6 max-w-sm w-full animate-fade-in-up" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-bold font-heading">Nova foto</h3>
              <X className="w-5 h-5 cursor-pointer text-gray-400" onClick={() => setUploadPreview(null)}/>
            </div>
            <div className="space-y-4">
              <div className="relative w-full aspect-[4/5] bg-canvas rounded-xl overflow-hidden border border-line/20">
                <img src={uploadPreview.previewUrl} className="w-full h-full object-cover" alt="Preview" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 uppercase tracking-wider mb-2">Adicionar legenda (opcional)</label>
                <textarea placeholder="Escreva uma legenda interessante..." className="input-field w-full text-sm resize-none h-20" value={uploadPreview.caption} onChange={e => setUploadPreview({...uploadPreview, caption: e.target.value})} maxLength={150} />
              </div>
              <button type="button" onClick={confirmUpload} disabled={isUploadingPhoto} className="w-full btn-primary !py-3.5 flex justify-center mt-2">
                {isUploadingPhoto ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Salvar foto'}
              </button>
            </div>
          </div>
        </div></Portal>
      )}

      {showPasswordModal && (
        <Portal><div className="back-button-intercept fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-6" onClick={() => setShowPasswordModal(false)}>
          <div className="glass-strong rounded-2xl p-6 max-w-sm w-full" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-6"><h3 className="text-lg font-bold">Alterar senha</h3><X className="w-5 h-5 cursor-pointer text-gray-400" onClick={() => setShowPasswordModal(false)}/></div>
            <form onSubmit={handleChangePassword} className="space-y-4">
              <input type="password" placeholder="Senha atual" required className="input-field w-full text-sm" value={passwordData.current_password} onChange={e => setPasswordData({...passwordData, current_password: e.target.value})} />
              <input type="password" placeholder="Nova senha" required autoComplete="new-password" className="input-field w-full text-sm" value={passwordData.new_password} onChange={e => setPasswordData({...passwordData, new_password: e.target.value})} />
              <p className="text-xs text-gray-500">Ao trocar a senha, os outros aparelhos são desconectados.</p>
              <button type="submit" disabled={isChangingPassword} className="w-full btn-primary !py-3 flex justify-center">{isChangingPassword ? <Loader2 className="w-5 h-5 animate-spin"/> : 'Confirmar'}</button>
            </form>
          </div>
        </div></Portal>
      )}

      {showDeleteModal && (
        <Portal><div className="back-button-intercept fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-6" onClick={() => { setShowDeleteModal(false); setDeletePassword(''); }}>
          <div className="glass-strong border border-red-500/20 rounded-2xl p-6 max-w-sm w-full" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-4"><div className="w-10 h-10 rounded-full bg-red-500/20 flex items-center justify-center"><AlertTriangle className="w-5 h-5 text-red-500" /></div><h3 className="text-lg font-bold text-red-400">Excluir conta?</h3></div>
            <p className="text-gray-300 text-sm mb-4">Esta ação é <strong>permanente e irreversível</strong>. Seu perfil, fotos, match e conversas serão apagados.</p>
            <form onSubmit={handleDeleteAccount}>
              <input
                type="password"
                placeholder="Digite sua senha para confirmar"
                className="input-field w-full text-sm mb-4"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                autoComplete="current-password"
                required
              />
              <div className="flex gap-3">
                <button type="button" onClick={() => { setShowDeleteModal(false); setDeletePassword(''); }} className="btn-secondary flex-1 !py-3">Cancelar</button>
                <button type="submit" disabled={isDeleting || !deletePassword} className="flex-1 py-3 rounded-full bg-red-600 text-white font-semibold hover:bg-red-500 transition-colors flex justify-center disabled:opacity-50">{isDeleting ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Excluir'}</button>
              </div>
            </form>
          </div>
        </div></Portal>
      )}

      {showPreviewModal && (
        <ProfilePreviewModal
          profile={{ ...profile, age: ageFromDob(user?.date_of_birth), is_verified: user?.is_verified }}
          onClose={() => setShowPreviewModal(false)}
          title="Assim os outros veem você"
        />
      )}

      {captionModalPhoto && (
        <Portal><div className="back-button-intercept fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-6" onClick={() => setCaptionModalPhoto(null)}>
          <div className="glass-strong rounded-2xl p-6 max-w-sm w-full" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-6"><h3 className="text-lg font-bold">Legenda da foto</h3><X className="w-5 h-5 cursor-pointer text-gray-400" onClick={() => setCaptionModalPhoto(null)}/></div>
            <form onSubmit={handleSaveCaption} className="space-y-4">
              <textarea placeholder="Escreva uma legenda..." className="input-field w-full text-sm resize-none h-20" value={captionText} onChange={e => setCaptionText(e.target.value)} maxLength={150} />
              <button type="submit" className="w-full btn-primary !py-3 flex justify-center">Salvar</button>
            </form>
          </div>
        </div></Portal>
      )}

      {showPromptModal && (
        <Portal><div className="back-button-intercept fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-6" onClick={() => setShowPromptModal(false)}>
          <div className="bg-canvas border border-line/20 rounded-2xl p-6 max-w-md w-full max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-6"><h3 className="text-lg font-bold font-heading">{promptData.id ? 'Editar resposta' : 'Escolher uma pergunta'}</h3><X className="w-5 h-5 cursor-pointer text-gray-400" onClick={() => setShowPromptModal(false)}/></div>
            <form onSubmit={handleSavePrompt} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">Pergunta</label>
                <select 
                  className="input-field w-full text-sm" 
                  value={promptData.question} 
                  onChange={e => setPromptData({...promptData, question: e.target.value})} 
                  required
                >
                  <option value="">Selecione uma pergunta</option>
                  {PROMPTS_LIST.map((q, idx) => (
                    <option key={idx} value={q}>{q}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">Resposta</label>
                <textarea 
                  placeholder="Sua resposta..." 
                  className="input-field w-full text-sm resize-none h-24" 
                  value={promptData.answer} 
                  onChange={e => setPromptData({...promptData, answer: e.target.value})} 
                  maxLength={500} 
                  required 
                />
              </div>
              <button type="submit" className="w-full btn-primary !py-3 flex justify-center">Salvar</button>
            </form>
          </div>
        </div></Portal>
      )}

      {showDobModal && (
        <Portal><div className="back-button-intercept fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-6" onClick={() => setShowDobModal(false)}>
          <div className="glass-strong rounded-2xl p-6 max-w-sm w-full" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-6"><h3 className="text-lg font-bold">Data de nascimento</h3><X className="w-5 h-5 cursor-pointer text-gray-400" onClick={() => setShowDobModal(false)}/></div>
            {dobCooldown ? (
              <div className="text-center">
                <div className="w-12 h-12 rounded-full bg-orange-500/10 flex items-center justify-center mx-auto mb-4">
                  <CalendarClock className="w-6 h-6 text-orange-400" />
                </div>
                <p className="text-sm text-gray-300 mb-2">Você alterou sua data de nascimento recentemente.</p>
                <p className="text-sm font-bold text-orange-400">Só poderá alterar novamente a partir de {dobCooldown.toLocaleDateString()}.</p>
                <button onClick={() => setShowDobModal(false)} className="w-full btn-secondary mt-6 !py-3">Voltar</button>
              </div>
            ) : (
              <form onSubmit={handleSaveDob} className="space-y-4">
                <p className="text-xs text-gray-400 mb-4">Atenção: Por questões de segurança, você só poderá alterar sua data de nascimento 1 vez a cada 3 meses.</p>
                <input 
                  type="date" 
                  required 
                  className="input-field w-full text-sm" 
                  value={dobText} 
                  onChange={e => setDobText(e.target.value)} 
                  min={new Date(new Date().setFullYear(new Date().getFullYear() - 99)).toISOString().split('T')[0]}
                  max={new Date(new Date().setFullYear(new Date().getFullYear() - 18)).toISOString().split('T')[0]}
                />
                <button type="submit" disabled={isChangingDob} className="w-full btn-primary !py-3 flex justify-center">{isChangingDob ? <Loader2 className="w-5 h-5 animate-spin"/> : 'Confirmar'}</button>
              </form>
            )}
          </div>
        </div></Portal>
      )}
    </AppLayout>
  );
}

function MenuItem({ icon: Icon, danger = false, children, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-3 py-3.5 rounded-xl text-left text-sm font-medium transition-colors ${danger ? 'text-red-400 hover:bg-red-500/10' : 'text-gray-200 hover:bg-fg/5'}`}
    >
      <Icon className="w-5 h-5 flex-shrink-0" /> {children}
    </button>
  );
}
