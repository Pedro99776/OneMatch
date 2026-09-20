export default function StepIdentity({ formData, setFormData }) {
  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const genderOptions = [
    { value: 'M', label: 'Masculino', emoji: '👨' },
    { value: 'F', label: 'Feminino', emoji: '👩' },
  ];

  const lookingForOptions = [
    { value: 'M', label: 'Homens', emoji: '👨' },
    { value: 'F', label: 'Mulheres', emoji: '👩' },
    { value: 'A', label: 'Todos', emoji: '💜' },
  ];

  const [bYear, bMonth, bDay] = (formData.date_of_birth || '--').split('-');

  const handleDateChange = (type, value) => {
    let y = bYear !== '' && bYear !== undefined ? bYear : '';
    let m = bMonth !== '' && bMonth !== undefined ? bMonth : '';
    let d = bDay !== '' && bDay !== undefined ? bDay : '';

    if (type === 'day') d = value.padStart(2, '0');
    if (type === 'month') m = value.padStart(2, '0');
    if (type === 'year') y = value;

    // Only set full date string if all parts are available, else keep building it
    setFormData({ ...formData, date_of_birth: `${y}-${m}-${d}` });
  };

  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 99 - 18 + 1 }, (_, i) => currentYear - 18 - i);
  const monthNames = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
  const months = Array.from({ length: 12 }, (_, i) => ({ value: i + 1, label: monthNames[i] }));
  const days = Array.from({ length: 31 }, (_, i) => i + 1);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="text-center mb-6">
        <h2 className="text-2xl font-bold font-heading mb-2">Quem é você?</h2>
        <p className="text-gray-400 text-sm">O básico para começarmos.</p>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-400 mb-2">
          Como quer ser chamado(a)? <span className="text-red-400">*</span>
        </label>
        <input
          type="text"
          name="display_name"
          value={formData.display_name}
          onChange={handleChange}
          placeholder="Seu nome ou apelido"
          className="input-field text-base !py-3"
          maxLength={50}
          required
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-400 mb-2">
          Data de Nascimento <span className="text-red-400">*</span>
        </label>
        <div className="grid grid-cols-3 gap-3">
          <select
            value={bDay && bDay !== '' ? parseInt(bDay, 10).toString() : ''}
            onChange={(e) => handleDateChange('day', e.target.value)}
            className="input-field text-base !py-3 appearance-none"
            required
          >
            <option value="" disabled>Dia</option>
            {days.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
          <select
            value={bMonth && bMonth !== '' ? parseInt(bMonth, 10).toString() : ''}
            onChange={(e) => handleDateChange('month', e.target.value)}
            className="input-field text-base !py-3 appearance-none"
            required
          >
            <option value="" disabled>Mês</option>
            {months.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
          <select
            value={bYear && bYear !== '' ? bYear : ''}
            onChange={(e) => handleDateChange('year', e.target.value)}
            className="input-field text-base !py-3 appearance-none"
            required
          >
            <option value="" disabled>Ano</option>
            {years.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-400 mb-3">
          Gênero <span className="text-red-400">*</span>
        </label>
        <div className="grid grid-cols-2 gap-3">
          {genderOptions.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setFormData({ ...formData, gender: opt.value })}
              className={`p-3.5 rounded-xl border text-sm font-medium transition-all flex items-center justify-center gap-2.5 ${
                formData.gender === opt.value
                  ? 'border-purple-500 bg-purple-500/10 text-purple-300'
                  : 'border-[rgba(139,92,246,0.15)] bg-[#16162a] text-gray-400 hover:border-[rgba(139,92,246,0.35)]'
              }`}
            >
              <span className="text-lg">{opt.emoji}</span>
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-400 mb-3">
          Tenho interesse em: <span className="text-red-400">*</span>
        </label>
        <div className="grid grid-cols-3 gap-2">
          {lookingForOptions.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setFormData({ ...formData, looking_for: opt.value })}
              className={`p-3 rounded-xl border text-sm font-medium transition-all flex flex-col items-center gap-1 ${
                formData.looking_for === opt.value
                  ? 'border-red-500 bg-red-500/10 text-red-300'
                  : 'border-[rgba(139,92,246,0.15)] bg-[#16162a] text-gray-400 hover:border-[rgba(139,92,246,0.35)]'
              }`}
            >
              <span className="text-lg">{opt.emoji}</span>
              <span className="text-xs">{opt.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
