import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { PROMPTS_LIST } from '../../data/promptsList';
import Sheet from '../ui/Sheet';

export default function StepPrompts({ formData, setFormData }) {
  const [showPromptList, setShowPromptList] = useState(false);

  const prompts = formData.prompts || [];
  const available = PROMPTS_LIST.filter((q) => !prompts.some((p) => p.question === q));

  const handleAddPrompt = (question) => {
    if (prompts.length >= 3) return;
    setFormData({ ...formData, prompts: [...prompts, { question, answer: '' }] });
    setShowPromptList(false);
  };

  const handleRemovePrompt = (index) => {
    setFormData({ ...formData, prompts: prompts.filter((_, i) => i !== index) });
  };

  const handleAnswerChange = (index, value) => {
    const newPrompts = [...prompts];
    newPrompts[index] = { ...newPrompts[index], answer: value };
    setFormData({ ...formData, prompts: newPrompts });
  };

  return (
    <div className="space-y-4">
      {prompts.map((prompt, index) => (
        <div key={prompt.question} className="bg-surface border border-line/10 rounded-sheet p-5 relative">
          <button
            type="button"
            onClick={() => handleRemovePrompt(index)}
            className="absolute top-3 right-3 w-9 h-9 rounded-full flex items-center justify-center text-gray-500 hover:text-gray-100 hover:bg-fg/5 transition-colors"
            aria-label="Tirar esta pergunta"
          >
            <X className="w-5 h-5" />
          </button>
          <h3 className="text-sm font-semibold text-gray-400 mb-2 pr-10">{prompt.question}</h3>
          <textarea
            value={prompt.answer}
            onChange={(e) => handleAnswerChange(index, e.target.value)}
            placeholder="Sua resposta..."
            aria-label={prompt.question}
            className="w-full bg-transparent border-none p-0 font-heading text-xl leading-snug text-gray-100 placeholder-gray-500 focus:outline-none focus:ring-0 resize-none h-24"
            maxLength={500}
            autoFocus={!prompt.answer}
          />
        </div>
      ))}

      {prompts.length < 3 && (
        <button
          type="button"
          onClick={() => setShowPromptList(true)}
          className="w-full py-5 rounded-sheet border-2 border-dashed border-line/20 hover:border-line/40 hover:bg-fg/[0.03] transition-colors flex items-center justify-center gap-2 text-sm font-semibold text-act-400"
        >
          <Plus className="w-4 h-4" />
          {prompts.length === 0 ? 'Escolher uma pergunta' : 'Escolher outra pergunta'}
        </button>
      )}

      <Sheet open={showPromptList} onClose={() => setShowPromptList(false)} title="Escolha uma pergunta">
        <div className="space-y-1 pb-2">
          {available.map((question) => (
            <button
              key={question}
              type="button"
              onClick={() => handleAddPrompt(question)}
              className="w-full text-left px-4 py-3.5 rounded-field text-[15px] text-gray-200 hover:bg-fg/5 transition-colors"
            >
              {question}
            </button>
          ))}
          {available.length === 0 && (
            <p className="text-center text-gray-400 py-10">Você já usou todas as perguntas.</p>
          )}
        </div>
      </Sheet>
    </div>
  );
}
