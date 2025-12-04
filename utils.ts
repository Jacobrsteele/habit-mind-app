import { Habit, FrequencyConfig, HabitLog } from './types';

export const formatDate = (date: Date): string => {
  return date.toISOString().split('T')[0];
};

const isNthWeekdayOfMonth = (date: Date, nth: number, targetWeekday: number): boolean => {
  if (date.getDay() !== targetWeekday) return false;
  const d = date.getDate();
  const weekNum = Math.ceil(d / 7);
  if (nth === 5) {
    const nextWeek = new Date(date);
    nextWeek.setDate(date.getDate() + 7);
    return nextWeek.getMonth() !== date.getMonth();
  }
  return weekNum === nth;
};

export const isHabitDue = (habit: Habit, dateStr: string): boolean => {
  if (!habit || !habit.frequency) return true; 
  if (habit.temporaryDueDates?.includes(dateStr)) return true;

  const date = new Date(dateStr + 'T00:00:00');
  const type = habit.frequency.type || 'daily';
  const daysOfWeek = habit.frequency.daysOfWeek;
  const dayOfMonth = habit.frequency.dayOfMonth;
  const pattern = habit.frequency.pattern;
  const dates = habit.frequency.dates;

  switch (type) {
    case 'daily':
        if (daysOfWeek && daysOfWeek.length > 0) return daysOfWeek.includes(date.getDay());
        return true;
    case 'weekdays':
      const day = date.getDay();
      return day !== 0 && day !== 6;
    case 'weekly':
      return daysOfWeek?.includes(date.getDay()) ?? false;
    case 'monthly':
      return date.getDate() === (dayOfMonth || 1);
    case 'quarterly':
       if (dates && dates.length > 0) return dates.includes(dateStr);
      if (!habit.createdAt) return false;
      const created = new Date(habit.createdAt);
      if (isNaN(created.getTime())) return false; 
      const mDiff = (date.getMonth() - created.getMonth()) + (12 * (date.getFullYear() - created.getFullYear()));
      return mDiff % 3 === 0 && date.getDate() === created.getDate();
    case 'pattern':
      if (!pattern) return false;
      return isNthWeekdayOfMonth(date, pattern.nth, pattern.weekday);
    default:
      return true;
  }
};

export const calculateStreak = (habit: Habit, todayStr: string): number => {
  let streak = 0;
  let current = new Date(todayStr);
  let daysChecked = 0;
  const todayLog = habit.history[todayStr];
  const todayComplete = todayLog?.status === 'completed';
  
  if (!todayComplete && isHabitDue(habit, todayStr)) {
      current.setDate(current.getDate() - 1);
  }

  while (daysChecked < 365 * 2) {
    const dateStr = formatDate(current);
    const isDue = isHabitDue(habit, dateStr);
    const log = habit.history[dateStr];
    if (isDue) {
       if (log?.status === 'completed') { streak++; } 
       else if (log?.status === 'skipped') {} 
       else { break; }
    }
    current.setDate(current.getDate() - 1);
    daysChecked++;
  }
  return streak;
};

export const formatDuration = (seconds: number): string => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
};

export const calculateHaloStats = (habits: Habit[]) => {
    let totalXP = 0;
    const XP_PER_COMPLETE = 100;
    const XP_PER_FAIL = -50;
    const CATEGORY_BONUS_MULTIPLIER = 1.25; 

    const allDates = new Set<string>();
    habits.forEach(h => { Object.keys(h.history).forEach(d => allDates.add(d)); });

    Array.from(allDates).sort().forEach(dateStr => {
        const habitsByCat: Record<string, { total: number, completed: number, xp: number }> = {};
        let dailyXP = 0;

        habits.forEach(h => {
             const isDue = isHabitDue(h, dateStr);
             const log = h.history[dateStr];
             if (!isDue && !log) return;

             if (!habitsByCat[h.category]) habitsByCat[h.category] = { total: 0, completed: 0, xp: 0 };
             if (isDue) habitsByCat[h.category].total++;

             if (log?.status === 'completed') {
                 dailyXP += XP_PER_COMPLETE;
                 habitsByCat[h.category].xp += XP_PER_COMPLETE;
                 if (isDue) habitsByCat[h.category].completed++;
             } else if (log?.status === 'failed') {
                 dailyXP += XP_PER_FAIL;
                 habitsByCat[h.category].xp += XP_PER_FAIL; 
             }
        });
        Object.values(habitsByCat).forEach(cat => {
            if (cat.total > 0 && cat.completed === cat.total) {
                const bonus = Math.floor(Math.max(0, cat.xp) * (CATEGORY_BONUS_MULTIPLIER - 1));
                dailyXP += bonus;
            }
        });
        totalXP += dailyXP;
    });

    totalXP = Math.max(0, totalXP);
    let level = Math.floor(Math.sqrt(totalXP / 40));
    level = Math.max(1, Math.min(50, level)); 
    const currentLevelXP = 40 * Math.pow(level, 2);
    const nextLevelXP = 40 * Math.pow(level + 1, 2);
    const range = nextLevelXP - currentLevelXP;
    const progress = ((totalXP - currentLevelXP) / range) * 100;
    return { totalXP, level, progress: Math.min(100, Math.max(0, progress)) };
};

export const playSound = (type: 'complete' | 'fail' | 'skip') => {
    const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    
    if (type === 'complete') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523.25, ctx.currentTime); 
        osc.frequency.exponentialRampToValueAtTime(1046.5, ctx.currentTime + 0.1); 
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);
        osc.start();
        osc.stop(ctx.currentTime + 0.5);
    } else if (type === 'fail') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(150, ctx.currentTime);
        osc.frequency.linearRampToValueAtTime(80, ctx.currentTime + 0.4);
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.4);
        osc.start();
        osc.stop(ctx.currentTime + 0.4);
    } else {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(300, ctx.currentTime);
        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.2);
        osc.start();
        osc.stop(ctx.currentTime + 0.2);
    }
}