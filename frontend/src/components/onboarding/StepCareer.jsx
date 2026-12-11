import { educationOptions } from '../../data/choices';
import { Label } from './fields';

export default function StepCareer({ formData, setFormData }) {
  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const text = (name, label, placeholder) => (
    <div>
      <Label htmlFor={`ob-${name}`}>{label}</Label>
      <input
        id={`ob-${name}`}
        type="text"
        name={name}
        value={formData[name]}
        onChange={handleChange}
        placeholder={placeholder}
        className="input-field text-base !py-3"
        maxLength={100}
      />
    </div>
  );

  return (
    <div className="space-y-6">
      {text('job_title', 'Profissão ou cargo', 'Ex: Engenheira de software')}
      {text('company', 'Onde trabalha', 'Ex: Nubank')}

      <div>
        <Label htmlFor="ob-education">Escolaridade</Label>
        <select id="ob-education" name="education" value={formData.education} onChange={handleChange} className="input-field text-base !py-3">
          <option value="">Selecione</option>
          {educationOptions.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
        </select>
      </div>

      {text('university', 'Faculdade', 'Ex: USP, PUC')}
    </div>
  );
}
