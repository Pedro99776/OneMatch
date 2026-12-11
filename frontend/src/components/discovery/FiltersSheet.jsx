import { useEffect, useState } from 'react';
import { Loader2, ChevronDown } from 'lucide-react';
import { educationOptions, religionOptions, politicsOptions } from '../../data/choices';
import RangeSlider from '../RangeSlider';
import Sheet from '../ui/Sheet';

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
 * Filtros do feed (janela que sobe de baixo, com rolagem).
 * Os filtros são estritos: quando ninguém passa neles, o feed mostra pessoas
 * fora deles e avisa (relaxed_filters).
 * `open` controla a janela (a saída anima antes de desmontar).
 */
export default function FiltersSheet({ open = true, profile, onClose, onSave }) {
  const [data, setData] = useState(() => fromProfile(profile));
  const [showAdvanced, setShowAdvanced] = useState(
    () => !!(profile?.filter_min_height || profile?.filter_max_height || profile?.filter_education?.length
      || profile?.filter_religion?.length || profile?.filter_politics?.length),
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Cada vez que abre, parte do que está salvo no perfil
  useEffect(() => {
    if (!open) return;
    setData(fromProfile(profile));
    setError('');
  }, [open, profile]);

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

  const chip = (selected) => `px-3 py-1.5 rounded-full text-sm font-medium border transition-colors ${
    selected
      ? 'bg-act-500/15 border-act-500 text-act-400'
      : 'bg-transparent border-line/20 text-gray-300 hover:border-line/40'
  }`;

  const label = 'block text-sm font-semibold text-gray-400 mb-2';

  const multi = (title, name, options) => (
    <div>
      <p className={label}>{title}</p>
      <div className="flex flex-wrap gap-2">
        {options.filter((o) => o.value !== 'prefer_not_to_say').map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={data[name].includes(o.value)}
            onClick={() => toggle(name, o.value)}
            className={chip(data[name].includes(o.value))}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );

  const footer = (
    <button type="submit" form="filters-form" disabled={saving} className="w-full btn-primary !py-3.5">
      <span className="flex items-center justify-center gap-2">
        {saving && <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />}
        Aplicar filtros
      </span>
    </button>
  );

  return (
    <Sheet open={open} onClose={onClose} title="Filtros" footer={footer} maxWidth={600}>
      <form id="filters-form" onSubmit={submit} className="space-y-6 pb-2">
        {error && (
          <div className="p-3 rounded-field bg-red-500/10 border border-red-500/20 text-red-400 text-sm" role="alert">{error}</div>
        )}

        <div>
          <div className="flex justify-between items-center mb-2">
            <label className="text-sm font-semibold text-gray-200" htmlFor="filter-distance">Distância máxima</label>
            <div className="flex items-center gap-1">
              <input
                id="filter-distance"
                type="number"
                inputMode="numeric"
                min={DISTANCE_MIN}
                max={DISTANCE_MAX}
                value={data.max_distance_km}
                onChange={(e) => setData({ ...data, max_distance_km: e.target.value })}
                className="bg-surface-2 border border-line/20 rounded-md text-gray-100 font-semibold text-sm w-16 text-center px-1 py-0.5 tabular-nums focus:outline-none focus:border-act-500"
              />
              <span className="text-sm text-gray-400 font-semibold">km</span>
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
              aria-label="Distância máxima"
              className="relative z-10"
            />
            <div className="absolute top-7 left-0 right-0 pointer-events-none px-[2px]" aria-hidden="true">
              {DISTANCE_MARKS.map((val) => (
                <div key={val}>
                  <div className="absolute w-[2px] h-1.5 bg-fg/20 -mt-[18px]" style={{ left: `calc(${((val - DISTANCE_MIN) / (DISTANCE_MAX - DISTANCE_MIN)) * 100}% - 1px)` }} />
                  <div className="absolute text-[11px] text-gray-500 font-medium tabular-nums -translate-x-1/2" style={{ left: `${((val - DISTANCE_MIN) / (DISTANCE_MAX - DISTANCE_MIN)) * 100}%` }}>{val}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-gray-200 mb-2" htmlFor="filter-min-age">Idade mínima</label>
            <input id="filter-min-age" type="number" inputMode="numeric" min="18" max="99" value={data.min_age_preference}
              onChange={(e) => setData({ ...data, min_age_preference: e.target.value })} className="input-field text-sm tabular-nums" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-200 mb-2" htmlFor="filter-max-age">Idade máxima</label>
            <input id="filter-max-age" type="number" inputMode="numeric" min="18" max="99" value={data.max_age_preference}
              onChange={(e) => setData({ ...data, max_age_preference: e.target.value })} className="input-field text-sm tabular-nums" />
          </div>
        </div>

        <div className="pt-4 border-t border-line/10">
          <button
            type="button"
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="w-full flex items-center justify-between gap-3 text-left -mx-2 px-2 py-2 rounded-field hover:bg-fg/5 transition-colors"
            aria-expanded={showAdvanced}
          >
            <div>
              <p className="text-sm font-semibold text-gray-100">
                Mais filtros
                {advancedCount > 0 && (
                  <span className="ml-2 px-2 py-0.5 rounded-full bg-act-500/15 text-act-400 text-xs tabular-nums">{advancedCount}</span>
                )}
              </p>
              <p className="text-xs text-gray-500 mt-1">Quem não preencheu o campo continua aparecendo para você.</p>
            </div>
            <ChevronDown className={`w-5 h-5 text-gray-400 flex-shrink-0 transition-transform duration-200 ${showAdvanced ? 'rotate-180' : ''}`} />
          </button>

          {showAdvanced && (
            <div className="space-y-5 mt-4">
              <div>
                <p className={label}>Altura (cm)</p>
                <div className="grid grid-cols-2 gap-4">
                  <input type="number" inputMode="numeric" placeholder="Mínima" value={data.filter_min_height ?? ''}
                    onChange={(e) => setData({ ...data, filter_min_height: e.target.value })} className="input-field text-sm tabular-nums" aria-label="Altura mínima" />
                  <input type="number" inputMode="numeric" placeholder="Máxima" value={data.filter_max_height ?? ''}
                    onChange={(e) => setData({ ...data, filter_max_height: e.target.value })} className="input-field text-sm tabular-nums" aria-label="Altura máxima" />
                </div>
              </div>
              {multi('Escolaridade', 'filter_education', educationOptions)}
              {multi('Religião', 'filter_religion', religionOptions)}
              {multi('Política', 'filter_politics', politicsOptions)}
            </div>
          )}
        </div>
      </form>
    </Sheet>
  );
}
