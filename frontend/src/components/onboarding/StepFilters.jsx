import { useState, useEffect } from 'react';
import { MapPin, Loader2, LocateFixed, ChevronDown, ChevronUp } from 'lucide-react';
import { reverseGeocode, forwardGeocode } from '../../services/geocoding';
import { educationOptions, religionOptions, politicsOptions } from '../../data/choices';
import { useToast } from '../../contexts/ToastContext';
import RangeSlider from '../RangeSlider';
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
      .then(data => setStates(data))
      .catch(err => console.error("Erro ao buscar estados", err));
  }, []);

  useEffect(() => {
    if (!formData.state) return;
    const selectedState = states.find(s => s.sigla === formData.state);
    // Even if we don't find it immediately in the array (e.g., initial load), we should fetch cities if we can.
    // The IBGE API actually accepts the UF sigla as well! Let's just use formData.state.
    fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${formData.state}/municipios?orderBy=nome`)
      .then(res => res.json())
      .then(data => setCities(data))
      .catch(err => console.error("Erro ao buscar cidades", err));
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
          toast.error("Seu navegador não suporta geolocalização.");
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

  return (
    <div className="space-y-6 animate-fade-in pb-10">
      <div className="text-center mb-6">
        <h2 className="text-2xl font-bold font-heading mb-2">Seus Filtros</h2>
        <p className="text-gray-400 text-sm">Quem você quer conhecer?</p>
      </div>

      <div className="card p-5 space-y-5">
        <h3 className="font-semibold text-purple-300">Localização <span className="text-red-400">*</span></h3>
        
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 uppercase mb-1.5">Estado</label>
            <select
              name="state"
              value={formData.state}
              onChange={handleStateChange}
              className="input-field text-sm appearance-none"
              required
            >
              <option value="" disabled>Selecione</option>
              {states.map(s => <option key={s.id} value={s.sigla}>{s.nome} ({s.sigla})</option>)}
              {formData.state && !states.find(s => s.sigla === formData.state) && (
                <option value={formData.state}>{formData.state}</option>
              )}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 uppercase mb-1.5">Cidade</label>
            <div className="relative">
              <MapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
              <input
                type="text"
                list="cities-datalist"
                name="city"
                value={formData.city || ''}
                onChange={handleCityChange}
                placeholder={formData.state ? "Digite o nome da cidade" : "Selecione o estado primeiro"}
                className="input-field !pl-10 text-sm"
                disabled={!formData.state}
                required
                autoComplete="off"
              />
              <datalist id="cities-datalist">
                {cities.map(c => <option key={c.id} value={c.nome} />)}
              </datalist>
            </div>
          </div>
        </div>

        <button 
          type="button" 
          onClick={handleGetLocation} 
          disabled={isLocating}
          className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border border-purple-500/30 text-purple-400 hover:bg-purple-500/10 text-sm transition-colors"
        >
          {isLocating ? <Loader2 className="w-4 h-4 animate-spin" /> : <LocateFixed className="w-4 h-4" />}
          Preencher com minha localização (GPS)
        </button>
      </div>

      <div className="card p-5 space-y-5">
        <h3 className="font-semibold text-purple-300">Básico (Estrito)</h3>
        
        <div>
          <div className="flex justify-between items-center mb-2">
            <label className="block text-sm font-medium text-gray-400">Distância Máxima</label>
            <span className="text-sm text-purple-400 font-medium">{formData.max_distance_km} km</span>
          </div>
          <RangeSlider 
            name="max_distance_km" 
            min="2" max="150" 
            value={formData.max_distance_km || 50} 
            onChange={handleChange} 
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-400 mb-2">Idade Mínima</label>
            <input 
              type="number" 
              name="min_age_preference" 
              value={formData.min_age_preference || ''} 
              onChange={handleChange} 
              className={`input-field text-sm ${isMinAgeError ? 'border-red-500' : ''}`}
            />
            {isMinAgeError && <p className="text-red-500 text-xs mt-1">Idade inválida (18 a 99).</p>}
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-400 mb-2">Idade Máxima</label>
            <input 
              type="number" 
              name="max_age_preference" 
              value={formData.max_age_preference || ''} 
              onChange={handleChange} 
              className={`input-field text-sm ${isMaxAgeError ? 'border-red-500' : ''}`}
            />
            {isMaxAgeError && <p className="text-red-500 text-xs mt-1">Idade inválida (18 a 99).</p>}
          </div>
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <button 
          type="button"
          onClick={() => setShowAdvanced(!showAdvanced)}
          className="w-full p-5 flex items-center justify-between text-left hover:bg-[#1a1a2e] transition-colors"
        >
          <div>
            <h3 className="font-semibold text-purple-300">Filtros Avançados (Sugestivos)</h3>
            <p className="text-xs text-gray-500 mt-1">Daremos preferência para quem se encaixar aqui.</p>
          </div>
          {showAdvanced ? <ChevronUp className="w-5 h-5 text-gray-400" /> : <ChevronDown className="w-5 h-5 text-gray-400" />}
        </button>

        {showAdvanced && (
          <div className="p-5 border-t border-[rgba(139,92,246,0.15)] space-y-6 bg-[#16162a]/50">
            
            <div>
              <label className="block text-sm font-medium text-gray-400 mb-3">Altura (cm)</label>
              <div className="grid grid-cols-2 gap-4">
                <input type="number" name="filter_min_height" placeholder="Mínima" value={formData.filter_min_height || ''} onChange={handleChange} className="input-field text-sm" />
                <input type="number" name="filter_max_height" placeholder="Máxima" value={formData.filter_max_height || ''} onChange={handleChange} className="input-field text-sm" />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-400 mb-3">Escolaridade (Selecione vários)</label>
              <div className="flex flex-wrap gap-2">
                {educationOptions.filter(opt => opt.value !== 'prefer_not_to_say').map(opt => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleMultiSelect('filter_education', opt.value)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                      (formData.filter_education || []).includes(opt.value)
                        ? 'bg-purple-500/20 border-purple-500 text-purple-300'
                        : 'bg-transparent border-[rgba(139,92,246,0.3)] text-gray-400 hover:border-purple-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-400 mb-3">Religião</label>
              <div className="flex flex-wrap gap-2">
                {religionOptions.filter(opt => opt.value !== 'prefer_not_to_say').map(opt => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleMultiSelect('filter_religion', opt.value)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                      (formData.filter_religion || []).includes(opt.value)
                        ? 'bg-purple-500/20 border-purple-500 text-purple-300'
                        : 'bg-transparent border-[rgba(139,92,246,0.3)] text-gray-400 hover:border-purple-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-400 mb-3">Política</label>
              <div className="flex flex-wrap gap-2">
                {politicsOptions.filter(opt => opt.value !== 'prefer_not_to_say').map(opt => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleMultiSelect('filter_politics', opt.value)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                      (formData.filter_politics || []).includes(opt.value)
                        ? 'bg-purple-500/20 border-purple-500 text-purple-300'
                        : 'bg-transparent border-[rgba(139,92,246,0.3)] text-gray-400 hover:border-purple-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

          </div>
        )}
      </div>

    </div>
  );
}
