import { religionOptions, politicsOptions, childrenOptions } from '../../data/choices';
import { Label } from './fields';

export default function StepAbout({ formData, setFormData }) {
  const isHeightError = formData.height_cm && (formData.height_cm < 100 || formData.height_cm > 250);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const select = (name, label, options) => (
    <div>
      <Label htmlFor={`ob-${name}`}>{label}</Label>
      <select id={`ob-${name}`} name={name} value={formData[name]} onChange={handleChange} className="input-field text-base !py-3">
        <option value="">Selecione</option>
        {options.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
      </select>
    </div>
  );

  return (
    <div className="space-y-6">
      <div>
        <Label htmlFor="ob-bio">Bio</Label>
        <textarea
          id="ob-bio"
          name="bio"
          value={formData.bio}
          onChange={handleChange}
          placeholder="O que alguém precisa saber antes de te chamar?"
          className="input-field resize-none h-28 text-base"
          maxLength={500}
        />
        <span className="text-xs text-gray-500 mt-1 block text-right tabular-nums">{formData.bio.length}/500</span>
      </div>

      <div>
        <Label htmlFor="ob-height">Altura (cm)</Label>
        <input
          id="ob-height"
          type="number"
          inputMode="numeric"
          name="height_cm"
          value={formData.height_cm || ''}
          onChange={handleChange}
          placeholder="Ex: 175"
          className={`input-field text-base !py-3 tabular-nums ${isHeightError ? '!border-red-500' : ''}`}
        />
        {isHeightError && <p className="text-red-400 text-xs mt-1">A altura deve ficar entre 100 e 250 cm.</p>}
      </div>

      {select('religion', 'Religião', religionOptions)}
      {select('politics', 'Posição política', politicsOptions)}
      {select('children', 'Filhos', childrenOptions)}
    </div>
  );
}
