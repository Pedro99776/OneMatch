import { useEffect, useState } from 'react';
import { X, Loader2, Save, ChevronDown, ChevronUp } from 'lucide-react';
import { educationOptions, religionOptions, politicsOptions } from '../../data/choices';
import RangeSlider from '../RangeSlider';
import Portal from '../Portal';

const DISTANCE_MIN = 2;
const DISTANCE_MAX = 150;
const DISTANCE_MARKS = [25, 50, 75, 100, 125, 150];

function fromProfile(profile) {
  return {
    max_distance_km: profile?.max_distance_km || 50,
    min_age_preference: profile?.min_age_preference || 18,
    max_age_preference: profile?.max_age_preference || 99,
    filter_min_height: profile?.filter_min_height ?? '',
    filter_max_height: profile?.filter_max_height ?? '',
    filter_education: profile?.filter_education || [],
    filter_religion: profile?.filter_religion || [],
    filter_politics: profile?.filter_politics || [],
  };
}

const toIntOrNull = (v) => {
  if (v === '' || v === null || v === undefined) return null;
  const n = parseInt(v, 10);
  return Number.isNaN(n) ? null : n;
};

/**
 * Filtros do feed (folha que sobe da parte de baixo, com rolagem).
 * Os filtros são estritos: quando ninguém passa neles, o feed mostra pessoas
 * fora deles e avisa (relaxed_filters).
 */
export default function FiltersSheet({ profile, onClose, onSave }) {
  const [data, setData] = useState(() => fromProfile(profile));
  const [showAdvanced, setShowAdvanced] = useState(
    () => !!(profile?.filter_min_height || profile?.filter_max_height || profile?.filter_education?.length
      || profile?.filter_religion?.length || profile?.filter_politics?.length),
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => setData(fromProfile(profile)), [profile]);

  const toggle = (name, value) => {
    const list = data[name] || [];
    setData({ ...data, [name]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value] });
  };

  const advancedCount = [
    data.filter_min_height !== '' && data.filter_min_height !== null,
    data.filter_max_height !== '' && data.filter_max_height !== null,
    data.filter_education.length > 0,
    data.filter_religion.length > 0,
    data.filter_politics.length > 0,
  ].filter(Boolean).length;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const minAge = toIntOrNull(data.min_age_preference) ?? 18;
    const maxAge = toIntOrNull(data.max_age_preference) ?? 99;
    if (minAge < 18 || maxAge > 99) return setError('As idades precisam ficar entre 18 e 99 anos.');
    if (minAge > maxAge) return setError('A idade mínima não pode ser maior que a máxima.');

    const minH = toIntOrNull(data.filter_min_height);
    const maxH = toIntOrNull(data.filter_max_height);
    if ((minH !== null && (minH < 100 || minH > 250)) || (maxH !== null && (maxH < 100 || maxH > 250))) {
      return setError('A altura precisa ficar entre 100 e 250 cm.');
    }
    if (minH !== null && maxH !== null && minH > maxH) return setError('A altura mínima não pode ser maior que a máxima.');

    const distance = Math.min(DISTANCE_MAX, Math.max(DISTANCE_MIN, toIntOrNull(data.max_distance_km) ?? 50));

    setSaving(true);
    const result = await onSave({
      ...data,
      max_distance_km: distance,
      min_age_preference: minAge,
      max_age_preference: maxAge,
      filter_min_height: minH,
      filter_max_height: maxH,
    });
    setSaving(false);
    if (!result?.success) {
      const err = result?.error;
      const first = err && typeof err === 'object' ? Object.values(err)[0] : null;
      setError(Array.isArray(first) ? first[0] : 'Não foi possível salvar os filtros.');
    }
  };

  const chip = (selected) => `px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
    selected
      ? 'bg-purple-500/20 border-purple-500 text-purple-300'
      : 'bg-transparent border-[rgba(139,92,246,0.3)] text-gray-400 hover:border-purple-400'
  }`;

  const multi = (label, name, options) => (
    <div>
      <label className="block text-xs font-medium text-gray-500 uppercase tracking-wider mb-2">{label}</label>
      <div className="flex flex-wrap gap-2">
        {options.filter((o) => o.value !== 'prefer_not_to_say').map((o) => (
          <button key={o.value} type="button" onClick={() => toggle(name, o.value)} className={chip(data[name].includes(o.value))}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <Portal><div
      className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex flex-col justify-end animate-fade-in"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        onSubmit={submit}
        className="bg-[#0a0a0f] rounded-t-3xl w-full max-w-[600px] mx-auto border-t border-[rgba(139,92,246,0.2)] shadow-[0_-10px_40px_rgba(139,92,246,0.1)] flex flex-col max-h-[90dvh]"
      >
        <div className="flex items-center justify-between px-6 pt-6 pb-4 flex-shrink-0">
          <h3 className="text-xl font-bold font-heading">Filtros de busca</h3>
          <button onClick={onClose} type="button" className="back-button-intercept text-gray-500 hover:text-gray-100 transition-colors" aria-label="Fechar">
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 space-y-6 pb-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm">{error}</div>
          )}

          <div>
            <div className="flex justify-between items-center mb-2">
              <label className="block text-sm font-medium text-gray-300" htmlFor="filter-distance">Distância máxima</label>
              <div className="flex items-center gap-1">
                <input
                  id="filter-distance"
                  type="number"
                  inputMode="numeric"
                  min={DISTANCE_MIN}
                  max={DISTANCE_MAX}
                  value={data.max_distance_km}
                  onChange={(e) => setData({ ...data, max_distance_km: e.target.value })}
                  className="bg-[#1a1a2e] border border-[rgba(139,92,246,0.3)] rounded-md text-purple-400 font-bold text-sm w-16 text-center px-1 py-0.5 focus:outline-none focus:border-purple-500"
                />
                <span className="text-sm text-purple-400 font-bold">km</span>
              </div>
            </div>
            <div className="relative pt-2 pb-6">
              <RangeSlider
                name="max_distance_km"
                min={DISTANCE_MIN}
                max={DISTANCE_MAX}
                value={toIntOrNull(data.max_distance_km) ?? 50}
                onChange={(e) => {
                  let val = parseInt(e.target.value, 10);
                  const closest = DISTANCE_MARKS.find((a) => Math.abs(a - val) <= 4);
                  if (closest) val = closest;
                  setData({ ...data, max_distance_km: val });
                }}
                className="relative z-10"
              />
              <div className="absolute top-7 left-0 right-0 pointer-events-none px-[2px]">
                {DISTANCE_MARKS.map((val) => (
                  <div key={val}>
                    <div className="absolute w-[2px] h-1.5 bg-purple-500/50 -mt-[18px]" style={{ left: `calc(${((val - DISTANCE_MIN) / (DISTANCE_MAX - DISTANCE_MIN)) * 100}% - 1px)` }} />
                    <div className="absolute text-[10px] text-gray-400 font-medium -translate-x-1/2" style={{ left: `${((val - DISTANCE_MIN) / (DISTANCE_MAX - DISTANCE_MIN)) * 100}%` }}>{val}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2" htmlFor="filter-min-age">Idade mínima</label>
              <input id="filter-min-age" type="number" inputMode="numeric" min="18" max="99" value={data.min_age_preference}
                onChange={(e) => setData({ ...data, min_age_preference: e.target.value })} className="input-field text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2" htmlFor="filter-max-age">Idade máxima</label>
              <input id="filter-max-age" type="number" inputMode="numeric" min="18" max="99" value={data.max_age_preference}
                onChange={(e) => setData({ ...data, max_age_preference: e.target.value })} className="input-field text-sm" />
            </div>
          </div>

          <div className="pt-4 border-t border-[rgba(139,92,246,0.1)]">
            <button
              type="button"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="w-full flex items-center justify-between text-left hover:bg-white/[0.02] p-2 rounded-xl transition-colors"
              aria-expanded={showAdvanced}
            >
              <div>
                <h4 className="text-sm font-semibold text-purple-300">
                  Filtros avançados {advancedCount > 0 && <span className="ml-1 px-1.5 py-0.5 rounded-full bg-purple-500/20 text-[10px]">{advancedCount}</span>}
                </h4>
                <p className="text-xs text-gray-500 mt-1">Quem não preencheu o campo continua aparecendo para você.</p>
              </div>
              {showAdvanced ? <ChevronUp className="w-5 h-5 text-gray-400" /> : <ChevronDown className="w-5 h-5 text-gray-400" />}
            </button>

            {showAdvanced && (
              <div className="space-y-5 mt-4 p-2">
                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wider mb-2">Altura (cm)</label>
                  <div className="grid grid-cols-2 gap-4">
                    <input type="number" inputMode="numeric" placeholder="Mínima" value={data.filter_min_height ?? ''}
                      onChange={(e) => setData({ ...data, filter_min_height: e.target.value })} className="input-field text-sm" aria-label="Altura mínima" />
                    <input type="number" inputMode="numeric" placeholder="Máxima" value={data.filter_max_height ?? ''}
                      onChange={(e) => setData({ ...data, filter_max_height: e.target.value })} className="input-field text-sm" aria-label="Altura máxima" />
                  </div>
                </div>
                {multi('Escolaridade', 'filter_education', educationOptions)}
                {multi('Religião', 'filter_religion', religionOptions)}
                {multi('Política', 'filter_politics', politicsOptions)}
              </div>
            )}
          </div>
        </div>

        <div className="px-6 pt-3 flex-shrink-0 border-t border-[rgba(139,92,246,0.1)]" style={{ paddingBottom: 'calc(var(--sab) + 16px)' }}>
          <button type="submit" disabled={saving} className="w-full btn-primary !py-3.5">
            <span className="flex items-center justify-center gap-2">
              {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
              Aplicar filtros
            </span>
          </button>
        </div>
      </form>
    </div></Portal>
  );
}
