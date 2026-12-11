import { choiceClass, Label } from './fields';

const genderOptions = [
  { value: 'M', label: 'Homem' },
  { value: 'F', label: 'Mulher' },
];

const lookingForOptions = [
  { value: 'M', label: 'Homens' },
  { value: 'F', label: 'Mulheres' },
  { value: 'A', label: 'Todos' },
];

const monthNames = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/**
 * O básico, uma pergunta por tela:
 * part="name" (nome), "birth" (nascimento) ou "gender" (gênero e interesse).
 */
export default function StepIdentity({ formData, setFormData, part = 'name' }) {
  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  if (part === 'name') {
    return (
      <div>
        <label htmlFor="ob-name" className="sr-only">Nome ou apelido</label>
        <input
          id="ob-name"
          type="text"
          name="display_name"
          value={formData.display_name}
          onChange={handleChange}
          placeholder="Seu nome ou apelido"
          className="input-field !text-lg !py-3.5 font-heading"
          maxLength={50}
          autoComplete="given-name"
          autoFocus
        />
      </div>
    );
  }

  if (part === 'birth') {
    const [bYear, bMonth, bDay] = (formData.date_of_birth || '--').split('-');

    const handleDateChange = (type, value) => {
      let y = bYear || '';
      let m = bMonth || '';
      let d = bDay || '';
      if (type === 'day') d = value.padStart(2, '0');
      if (type === 'month') m = value.padStart(2, '0');
      if (type === 'year') y = value;
      // A data vai sendo montada; a validação confere se ficou completa
      setFormData({ ...formData, date_of_birth: `${y}-${m}-${d}` });
    };

    const currentYear = new Date().getFullYear();
    const years = Array.from({ length: 99 - 18 + 1 }, (_, i) => currentYear - 18 - i);
    const days = Array.from({ length: 31 }, (_, i) => i + 1);

    return (
      <div className="grid grid-cols-[1fr_1.6fr_1.2fr] gap-3">
        <div>
          <Label htmlFor="ob-day">Dia</Label>
          <select
            id="ob-day"
            value={bDay ? parseInt(bDay, 10).toString() : ''}
            onChange={(e) => handleDateChange('day', e.target.value)}
            className="input-field text-base !py-3 tabular-nums"
          >
            <option value="" disabled>Dia</option>
            {days.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        <div>
          <Label htmlFor="ob-month">Mês</Label>
          <select
            id="ob-month"
            value={bMonth ? parseInt(bMonth, 10).toString() : ''}
            onChange={(e) => handleDateChange('month', e.target.value)}
            className="input-field text-base !py-3"
          >
            <option value="" disabled>Mês</option>
            {monthNames.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
          </select>
        </div>
        <div>
          <Label htmlFor="ob-year">Ano</Label>
          <select
            id="ob-year"
            value={bYear || ''}
            onChange={(e) => handleDateChange('year', e.target.value)}
            className="input-field text-base !py-3 tabular-nums"
          >
            <option value="" disabled>Ano</option>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <fieldset>
        <legend className="text-sm font-semibold text-gray-400 mb-3">Eu sou</legend>
        <div className="grid grid-cols-2 gap-3">
          {genderOptions.map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={formData.gender === opt.value}
              onClick={() => setFormData({ ...formData, gender: opt.value })}
              className={choiceClass(formData.gender === opt.value, 'py-4 text-base')}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-semibold text-gray-400 mb-3">Quero conhecer</legend>
        <div className="grid grid-cols-3 gap-3">
          {lookingForOptions.map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={formData.looking_for === opt.value}
              onClick={() => setFormData({ ...formData, looking_for: opt.value })}
              className={choiceClass(formData.looking_for === opt.value, 'py-4 text-base')}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
