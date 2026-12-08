export type FamilyDeckId = 'kenangan' | 'mimpi' | 'nilai' | 'uang' | 'ortu_anak';

export interface DailyPromptItem {
  prompt_id: string;
  question: string;
  hint: string;
}

export interface FamilyDeckMeta {
  deck_id: FamilyDeckId;
  title: string;
  subtitle: string;
  toneClass: string;
}

export interface FamilyCardItem {
  card_id: string;
  deck_id: FamilyDeckId;
  prompt: string;
  follow_up: string;
}

export interface DailyAnswerView {
  user_id: string;
  display_name: string;
  has_answered: boolean;
  is_hidden: boolean;
  answer_text: string | null;
  answered_at: string | null;
}

export interface DailyDaySnapshot {
  date_key: string;
  prompt_id: string;
  is_revealed: boolean;
  active_member_count: number;
  answered_count: number;
  my_answer: string | null;
  answers: DailyAnswerView[];
}

export interface FamilyDailyStateData {
  today_key: string;
  streak_days: number;
  active_member_count: number;
  today: DailyDaySnapshot;
  history: DailyDaySnapshot[];
  migration_required?: boolean;
}

export interface FamilyFavoritesData {
  favorite_card_ids: string[];
  migration_required?: boolean;
}
