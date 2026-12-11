import { useState } from 'react';
import { Plus, X } from 'lucide-react';

export default function StepPhotos({ formData, setFormData }) {
  const [error, setError] = useState('');
  // Foto que acabou de entrar: só ela ganha a animação de assentar
  const [justAdded, setJustAdded] = useState(null);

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
            if (width > MAX_WIDTH) {
              height *= MAX_WIDTH / width;
              width = MAX_WIDTH;
            }
          } else {
            if (height > MAX_HEIGHT) {
              width *= MAX_HEIGHT / height;
              height = MAX_HEIGHT;
            }
          }
          
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          
          canvas.toBlob(
            (blob) => {
              if (!blob) return reject(new Error('Canvas is empty'));
              const compressedFile = new File([blob], file.name, {
                type: 'image/jpeg',
                lastModified: Date.now(),
              });
              resolve(compressedFile);
            },
            'image/jpeg',
            0.8
          );
        };
        img.onerror = (error) => reject(error);
      };
      reader.onerror = (error) => reject(error);
    });
  };

  const handlePhotoUpload = async (e, index) => {
    setError('');
    const file = e.target.files[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setError('A imagem é muito grande. O limite máximo é 5MB.');
      return;
    }

    try {
      const compressedFile = await compressImage(file);
      const previewUrl = URL.createObjectURL(compressedFile);
      
      const newPhotos = [...(formData.photos || [])];
      newPhotos[index] = {
        file: compressedFile,
        preview: previewUrl,
        caption: newPhotos[index]?.caption || '',
        is_primary: index === 0
      };
      
      setFormData({ ...formData, photos: newPhotos });
      setJustAdded(index);
    } catch (err) {
      console.error(err);
      setError('Erro ao processar imagem.');
    }
    e.target.value = null;
  };

  const handleRemovePhoto = (index) => {
    const newPhotos = [...(formData.photos || [])];
    if (newPhotos[index]?.preview) {
      URL.revokeObjectURL(newPhotos[index].preview);
    }
    newPhotos[index] = null;
    
    // Ensure index 0 is always marked as primary if it exists
    const nextPrimaryIndex = newPhotos.findIndex(p => p !== null);
    if (nextPrimaryIndex !== -1) {
      newPhotos[nextPrimaryIndex].is_primary = true;
    }
    
    setFormData({ ...formData, photos: newPhotos });
  };

  const handleCaptionChange = (index, value) => {
    const newPhotos = [...(formData.photos || [])];
    if (newPhotos[index]) {
      newPhotos[index].caption = value;
      setFormData({ ...formData, photos: newPhotos });
    }
  };

  const photos = formData.photos || Array(6).fill(null);

  return (
    <div>
      {error && (
        <p role="alert" className="mb-4 px-4 py-3 rounded-field bg-red-500/10 text-red-400 text-sm">{error}</p>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {[...Array(6)].map((_, index) => {
          const photo = photos[index];
          return (
            <div key={index} className="flex flex-col gap-2">
              <div className="relative aspect-[3/4] rounded-field overflow-hidden bg-surface border border-line/10">
                {photo?.preview ? (
                  <div key={photo.preview} className={`absolute inset-0 ${justAdded === index ? 'ob-settle' : ''}`}>
                    <img src={photo.preview} alt="" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto(index)}
                      className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/60 flex items-center justify-center text-white hover:bg-black/80 transition-colors"
                      aria-label="Remover foto"
                    >
                      <X className="w-4 h-4" />
                    </button>
                    {photo.is_primary && (
                      <span className="absolute bottom-2 left-2 px-2 py-1 rounded-full bg-black/60 text-[11px] text-white font-semibold">
                        Principal
                      </span>
                    )}
                  </div>
                ) : (
                  <label className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 cursor-pointer border-2 border-dashed border-line/20 rounded-field hover:bg-fg/[0.03] hover:border-line/40 transition-colors">
                    <Plus className="w-5 h-5 text-act-400" />
                    <span className="text-xs text-gray-400 font-medium">{index === 0 ? 'Foto principal' : 'Adicionar'}</span>
                    <input type="file" accept="image/jpeg, image/png, image/webp" className="sr-only" onChange={(e) => handlePhotoUpload(e, index)} />
                  </label>
                )}
              </div>

              {photo?.preview && (
                <input
                  type="text"
                  value={photo.caption || ''}
                  onChange={(e) => handleCaptionChange(index, e.target.value)}
                  placeholder="Legenda (opcional)"
                  aria-label="Legenda da foto"
                  className="input-field !py-2 !px-3 text-sm"
                  maxLength={150}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
