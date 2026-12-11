import { useState, useEffect } from 'react';
import { Loader2, LocateFixed, ChevronDown } from 'lucide-react';
import { reverseGeocode, forwardGeocode, toUF } from '../../services/geocoding';
import { educationOptions, religionOptions, politicsOptions } from '../../data/choices';
import { useToast } from '../../contexts/ToastContext';
import RangeSlider from '../RangeSlider';
import { Label, chipClass } from './fields';
import { Geolocation } from '@capacitor/geolocation';
import { Capacitor } from '@capacitor/core';

export default function StepFilters({ formData, setFormData }) {
  const [isLocating, setIsLocating] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [states, setStates] = useState([]);
  const [cities, setCities] = useState([]);
  const toast = useToast();

  useEffect(() => {
    fetch('https://servicodados.ibge.gov.br/api/v1/localidades/estados?orderBy=nome')
      .then(res => res.json())
      .then(data => setStates(Array.isArray(data) ? data : []))
      .catch(err => console.error("Erro ao buscar estados", err));
  }, []);

  // Lista de cidades do estado (o IBGE só aceita a sigla; com outra coisa responde um erro)
  useEffect(() => {
    const uf = toUF(formData.state);
    if (!uf) { setCities([]); return undefined; }
    let alive = true;
    fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios?orderBy=nome`)
      .then(res => res.json())
      .then(data => { if (alive) setCities(Array.isArray(data) ? data : []); })
      .catch(err => console.error("Erro ao buscar cidades", err));
    return () => { alive = false; };
  }, [formData.state]);

  const isMinAgeError = formData.min_age_preference && (formData.min_age_preference < 18 || formData.min_age_preference > 99);
  const isMaxAgeError = formData.max_age_preference && (formData.max_age_preference < 18 || formData.max_age_preference > 99);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleStateChange = (e) => {
    const newState = e.target.value;
    setFormData({ ...formData, state: newState, city: '', latitude: null, longitude: null });
  };

  const handleCityChange = async (e) => {
    const newCity = e.target.value;
    setFormData(prev => ({ ...prev, city: newCity }));
    
    // Apenas busca as coordenadas se a cidade digitada existir na lista do estado
    const normalize = (str) => str ? str.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() : '';
    const isValidCity = cities.find(c => normalize(c.nome) === normalize(newCity));
    if (isValidCity) {
      setIsLocating(true);
      const coords = await forwardGeocode(isValidCity.nome, formData.state);
      if (coords) {
        setFormData(prev => ({ ...prev, city: isValidCity.nome, latitude: coords.latitude, longitude: coords.longitude }));
      }
      setIsLocating(false);
    }
  };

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

  /** Preenche estado e cidade a partir das coordenadas. Fora do Brasil, só guarda as coordenadas. */
  const applyPosition = async (lat, lng) => {
    const geo = await reverseGeocode(lat, lng);
    const uf = toUF(geo?.state);
    setFormData(prev => ({
      ...prev,
      latitude: lat,
      longitude: lng,
      ...(uf ? { state: uf, city: geo.city || '' } : {}),
    }));
    if (uf && geo.city) toast.success(`Localização: ${geo.city}, ${uf}`);
    else toast.info('Não encontramos sua cidade. Escolha o estado e a cidade na lista.');
  };

  const handleGetLocation = async () => {
    setIsLocating(true);
    try {
      if (Capacitor.isNativePlatform()) {
        const perm = await Geolocation.checkPermissions();
        if (perm.location !== 'granted') {
          const req = await Geolocation.requestPermissions();
          if (req.location !== 'granted') {
            toast.error("Permissão de localização negada.");
            setIsLocating(false);
            return;
          }
        }
        const pos = await Geolocation.getCurrentPosition({ timeout: 10000, enableHighAccuracy: true });
        await applyPosition(pos.coords.latitude, pos.coords.longitude);
        setIsLocating(false);
      } else {
        if (!navigator.geolocation) {
          toast.error("Seu navegador não suporta geolocalização.");
          setIsLocating(false);
          return;
        }
        navigator.geolocation.getCurrentPosition(async (position) => {
          try {
            await applyPosition(position.coords.latitude, position.coords.longitude);
          } finally {
            setIsLocating(false);
          }
        }, (error) => {
          console.error(error);
          toast.error("Não foi possível obter sua localização. Verifique as permissões do navegador.");
          setIsLocating(false);
        }, { timeout: 10000, enableHighAccuracy: true });
      }
    } catch (error) {
      console.error(error);
      toast.error("Não foi possível obter sua localização.");
      setIsLocating(false);
    }
  };

  const chips = (name, options) => (
    <div className="flex flex-wrap gap-2">
      {options.filter(opt => opt.value !== 'prefer_not_to_say').map(opt => {
        const selected = (formData[name] || []).includes(opt.value);
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={selected}
            onClick={() => handleMultiSelect(name, opt.value)}
            className={chipClass(selected)}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-5">
      <section className="bg-surface border border-line/10 rounded-sheet p-5 space-y-4">
        <h2 className="font-semibold text-gray-100">Onde você está</h2>

        <div className="grid grid-cols-[minmax(7.5rem,0.9fr)_minmax(0,1.4fr)] gap-3">
          <div>
            <Label htmlFor="ob-state">Estado</Label>
            <select
              id="ob-state"
              name="state"
              value={formData.state}
              onChange={handleStateChange}
              className="input-field text-base !py-3"
            >
              <option value="" disabled>Selecione</option>
              {states.map(s => <option key={s.id} value={s.sigla}>{s.nome}</option>)}
              {formData.state && !states.find(s => s.sigla === formData.state) && (
                <option value={formData.state}>{formData.state}</option>
              )}
            </select>
          </div>
          <div>
            <Label htmlFor="ob-city">Cidade</Label>
            <input
              id="ob-city"
              type="text"
              list="cities-datalist"
              name="city"
              value={formData.city || ''}
              onChange={handleCityChange}
              placeholder={formData.state ? 'Nome da cidade' : 'Escolha o estado'}
              className="input-field text-base !py-3"
              disabled={!formData.state}
              autoComplete="off"
            />
            <datalist id="cities-datalist">
              {cities.map(c => <option key={c.id} value={c.nome} />)}
            </datalist>
          </div>
        </div>

        <button
          type="button"
          onClick={handleGetLocation}
          disabled={isLocating}
          className="inline-flex items-center gap-2 text-sm font-semibold text-act-400 hover:text-act-300 disabled:opacity-60 transition-colors"
        >
          {isLocating ? <Loader2 className="w-4 h-4 animate-spin" /> : <LocateFixed className="w-4 h-4" />}
          Usar minha localização
        </button>
      </section>

      <section className="bg-surface border border-line/10 rounded-sheet p-5 space-y-5">
        <h2 className="font-semibold text-gray-100">Distância e idade</h2>

        <div>
          <div className="flex justify-between items-center mb-2">
            <span className="text-sm font-semibold text-gray-400">Distância máxima</span>
            <span className="text-sm text-gray-100 font-semibold tabular-nums">{formData.max_distance_km} km</span>
          </div>
          <RangeSlider
            name="max_distance_km"
            min="2" max="150"
            value={formData.max_distance_km || 50}
            onChange={handleChange}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="ob-min-age">Idade mínima</Label>
            <input
              id="ob-min-age"
              type="number"
              inputMode="numeric"
              name="min_age_preference"
              value={formData.min_age_preference || ''}
              onChange={handleChange}
              className={`input-field text-base !py-3 tabular-nums ${isMinAgeError ? '!border-red-500' : ''}`}
            />
            {isMinAgeError && <p className="text-red-400 text-xs mt-1">Use de 18 a 99.</p>}
          </div>
          <div>
            <Label htmlFor="ob-max-age">Idade máxima</Label>
            <input
              id="ob-max-age"
              type="number"
              inputMode="numeric"
              name="max_age_preference"
              value={formData.max_age_preference || ''}
              onChange={handleChange}
              className={`input-field text-base !py-3 tabular-nums ${isMaxAgeError ? '!border-red-500' : ''}`}
            />
            {isMaxAgeError && <p className="text-red-400 text-xs mt-1">Use de 18 a 99.</p>}
          </div>
        </div>
      </section>

      <section className="bg-surface border border-line/10 rounded-sheet overflow-hidden">
        <button
          type="button"
          aria-expanded={showAdvanced}
          onClick={() => setShowAdvanced(!showAdvanced)}
          className="w-full p-5 flex items-center justify-between gap-3 text-left hover:bg-fg/[0.03] transition-colors"
        >
          <span>
            <span className="block font-semibold text-gray-100">Mais filtros</span>
            <span className="block text-sm text-gray-400 mt-0.5">Opcional. Quem combinar aparece primeiro.</span>
          </span>
          <ChevronDown className={`w-5 h-5 text-gray-400 flex-shrink-0 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
        </button>

        {showAdvanced && (
          <div className="px-5 pb-5 pt-1 space-y-6">
            <div>
              <span className="block text-sm font-semibold text-gray-400 mb-2">Altura (cm)</span>
              <div className="grid grid-cols-2 gap-3">
                <input type="number" inputMode="numeric" name="filter_min_height" placeholder="Mínima" aria-label="Altura mínima" value={formData.filter_min_height || ''} onChange={handleChange} className="input-field text-base !py-3 tabular-nums" />
                <input type="number" inputMode="numeric" name="filter_max_height" placeholder="Máxima" aria-label="Altura máxima" value={formData.filter_max_height || ''} onChange={handleChange} className="input-field text-base !py-3 tabular-nums" />
              </div>
            </div>

            <div>
              <span className="block text-sm font-semibold text-gray-400 mb-2">Escolaridade</span>
              {chips('filter_education', educationOptions)}
            </div>

            <div>
              <span className="block text-sm font-semibold text-gray-400 mb-2">Religião</span>
              {chips('filter_religion', religionOptions)}
            </div>

            <div>
              <span className="block text-sm font-semibold text-gray-400 mb-2">Política</span>
              {chips('filter_politics', politicsOptions)}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
