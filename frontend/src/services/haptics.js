/**
 * Vibração curta nos momentos certos (só no app nativo; na web não faz nada).
 *
 * - light: troca de aba, cartão passando do ponto de decisão, cadeado abrindo
 * - medium: curtida com comentário
 * - success: deu match
 * - warning: confirmar o fim do match
 *
 * Nunca lança erro: vibração é detalhe, não pode quebrar a tela.
 */
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

function run(fn) {
  try {
    if (!Capacitor.isNativePlatform()) return;
    const result = fn();
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch {
    // aparelho sem vibração: ignora
  }
}

export const haptic = {
  light: () => run(() => Haptics.impact({ style: ImpactStyle.Light })),
  medium: () => run(() => Haptics.impact({ style: ImpactStyle.Medium })),
  success: () => run(() => Haptics.notification({ type: NotificationType.Success })),
  warning: () => run(() => Haptics.notification({ type: NotificationType.Warning })),
};

export default haptic;
