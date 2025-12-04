export type FrequencyType = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'quarterly' | 'pattern';

export interface FrequencyConfig {
  type: FrequencyType;
  daysOfWeek?: number[]; 
  dayOfMonth?: number; 
  dates?: string[]; 
  pattern?: { nth: number; weekday: number; };
}

export type HabitType = 'boolean' | 'numeric' | 'timer' | 'bad';

export interface GoalConfig {
  target: number;
  unit: string;
  step?: number; 
  initialValue?: number;
}

export type LogStatus = 'completed' | 'failed' | 'skipped' | 'pending';

export interface HabitLog {
  status: LogStatus;
  value: number; 
  timeSpent?: number; 
  notes?: string;
}

export interface Habit {
  id: string;
  userId?: string; 
  title: string;
  description?: string;
  category: string;
  type: HabitType;
  frequency: FrequencyConfig;
  goalConfig?: GoalConfig; 
  history: Record<string, HabitLog>; 
  streak: number;
  order: number;
  archived: boolean;
  createdAt: string;
  temporaryDueDates?: string[];
}

export interface HabitSuggestion {
  title: string;
  description: string;
  category: string;
  frequency: FrequencyConfig;
  type: HabitType;
  goalConfig?: GoalConfig;
  reason: string;
}

export interface DayStats {
  date: string;
  completed: number;
  total: number;
}

export type Mood = 'good' | 'neutral' | 'bad';

export interface JournalEntry {
  userId?: string; 
  date: string; 
  text: string;
  mood: Mood;
}