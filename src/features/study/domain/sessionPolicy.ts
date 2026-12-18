import type { StudyMode } from './setAnalytics';

export const keepsProgress = (mode: StudyMode) => mode === 'sequential';
export const canAdvance = (selected: number | null, revealed: boolean, saving: boolean) =>
  !saving && (revealed || selected !== null);

// State updates are batched. Claim the transition synchronously before a second tap or timeout.
export class AnswerGate {
  private phase: 'open' | 'revealed' | 'leaving' = 'open';
  reset(revealed = false) { this.phase = revealed ? 'revealed' : 'open'; }
  reveal() {
    if (this.phase !== 'open') return false;
    this.phase = 'revealed';
    return true;
  }
  advance() {
    if (this.phase !== 'revealed') return false;
    this.phase = 'leaving';
    return true;
  }
}
