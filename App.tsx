import React, { useState, useEffect, useMemo } from 'react';
import HabitList from './components/HabitList';
import HabitStats from './components/HabitStats';
import AddHabitModal from './components/AddHabitModal';
import JournalSection from './components/JournalSection';
import HabitStatsModal from './components/HabitStatsModal';
import CloudModal from './components/CloudModal';
import Confetti from './components/Confetti';
import HorizontalCalendar from './components/HorizontalCalendar';
import SkipReasonModal from './components/SkipReasonModal';
import { RankEmblem, getRankName } from './components/RankIcons';
import { Habit, JournalEntry, HabitLog } from './types';
import { PlusIcon, ListIcon, ActivityIcon, BookIcon, CloudIcon } from './components/Icons';
import { calculateStreak, isHabitDue, formatDate, calculateHaloStats, playSound } from './utils';
import { subscribeToAuth, subscribeToHabits, subscribeToJournal, saveHabitToCloud, deleteHabitFromCloud, saveJournalToCloud, deleteJournalFromCloud, initializeFirebase } from './services/firebase';

type Tab = 'habits' | 'stats' | 'journal';

const App: React.FC = () => {
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('habitmind_theme') === 'dark');
  const [activeTab, setActiveTab] = useState<Tab>('habits');
  const [selectedDate, setSelectedDate] = useState(formatDate(new Date()));
  const [showMissedModal, setShowMissedModal] = useState(false);
  const [missedHabits, setMissedHabits] = useState<Habit[]>([]);
  const [skipModalHabitId, setSkipModalHabitId] = useState<string | null>(null);
  const [user, setUser] = useState<any>(null);
  const [isCloudModalOpen, setIsCloudModalOpen] = useState(false);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [statsModalHabit, setStatsModalHabit] = useState<Habit | null>(null);
  const [confettiTrigger, setConfettiTrigger] = useState(false);

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('habitmind_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('habitmind_theme', 'light');
    }
  }, [darkMode]);

  useEffect(() => {
    initializeFirebase();
    const unsubscribeAuth = subscribeToAuth((u) => setUser(u));
    return () => unsubscribeAuth();
  }, []);

  useEffect(() => {
    if (user) {
        const unsubHabits = subscribeToHabits(user.uid, (data) => setHabits(data));
        const unsubJournal = subscribeToJournal(user.uid, (data) => setJournalEntries(data));
        return () => { unsubHabits(); unsubJournal(); };
    } else {
        const loadLocal = () => {
            const savedHabits = localStorage.getItem('habitmind_data');
            if (savedHabits) {
                try {
                    const parsed = JSON.parse(savedHabits);
                    if (Array.isArray(parsed)) setHabits(parsed);
                } catch(e) {}
            }
            const savedJournal = localStorage.getItem('habitmind_journal');
            if (savedJournal) {
                 try {
                     const parsed = JSON.parse(savedJournal);
                     if (Array.isArray(parsed)) setJournalEntries(parsed);
                 } catch(e) {}
            }
        };
        loadLocal();
    }
  }, [user]);

  useEffect(() => {
    if (!user) localStorage.setItem('habitmind_data', JSON.stringify(habits));
  }, [habits, user]);

  useEffect(() => {
    if (!user) localStorage.setItem('habitmind_journal', JSON.stringify(journalEntries));
  }, [journalEntries, user]);

  useEffect(() => {
      if (habits.length === 0) return;
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayStr = formatDate(yesterday);
      
      const missed = habits.filter(h => {
          if (h.createdAt && h.createdAt.split('T')[0] > yesterdayStr) return false;
          if (!isHabitDue(h, yesterdayStr)) return false;
          const log = h.history[yesterdayStr];
          return !log || log.status === 'pending';
      });

      if (missed.length > 0) {
          const timer = setTimeout(() => {
              setMissedHabits(missed);
              setShowMissedModal(true);
          }, 1000);
          return () => clearTimeout(timer);
      }
  }, [habits.length > 0]);

  const { totalXP, level, progress } = useMemo(() => calculateHaloStats(habits), [habits]);

  const recentSkipReasons = useMemo(() => {
      const reasons = new Set<string>();
      habits.forEach(h => {
          (Object.values(h.history) as HabitLog[]).forEach(log => {
              if (log.status === 'skipped' && log.notes) reasons.add(log.notes);
          });
      });
      return Array.from(reasons);
  }, [habits]);

  const handleAddHabit = async (newHabitData: any) => {
    const frequency = newHabitData.frequency || { type: 'daily' };
    const newHabit: Habit = {
      id: Date.now().toString(36) + Math.random().toString(36).substr(2),
      userId: user ? user.uid : undefined,
      ...newHabitData,
      frequency, 
      streak: 0,
      history: {},
      createdAt: new Date().toISOString(),
      order: habits.length,
      archived: false
    };
    if (user) await saveHabitToCloud(newHabit);
    else setHabits(prev => [newHabit, ...prev]);
  };

  const handleUpdateHabitLog = async (id: string, log: HabitLog) => {
    const habit = habits.find(h => h.id === id);
    if (!habit) return;
    const newHistory = { ...habit.history, [selectedDate]: log };
    const tempHabit = { ...habit, history: newHistory };
    const streak = calculateStreak(tempHabit, formatDate(new Date()));
    const updatedHabit = { ...tempHabit, streak };
    if (log.status === 'completed' && habit.history[selectedDate]?.status !== 'completed') {
        setConfettiTrigger(true);
        setTimeout(() => setConfettiTrigger(false), 100);
    }
    if (user) await saveHabitToCloud(updatedHabit);
    else setHabits(prev => prev.map(h => h.id === id ? updatedHabit : h));
  };

  const handleSkipRequest = (id: string) => setSkipModalHabitId(id);
  const handleConfirmSkip = (reason: string) => {
      if (skipModalHabitId) {
          handleUpdateHabitLog(skipModalHabitId, { status: 'skipped', value: 0, notes: reason });
          playSound('skip');
          setSkipModalHabitId(null);
      }
  };

  const handleDeleteHabit = async (id: string) => {
    if (confirm('Delete this habit?')) {
      if (user) await deleteHabitFromCloud(id);
      else setHabits(prev => prev.filter(h => h.id !== id));
      if (statsModalHabit?.id === id) setStatsModalHabit(null);
    }
  };

  const handleToggleArchive = async (id: string) => {
      const habit = habits.find(h => h.id === id);
      if (!habit) return;
      const updated = { ...habit, archived: !habit.archived };
      if (user) await saveHabitToCloud(updated);
      else setHabits(prev => prev.map(h => h.id === id ? updated : h));
  };
  
  const handleUpdateConfig = async (id: string, updates: Partial<Habit>) => {
    const habit = habits.find(h => h.id === id);
    if(!habit) return;
    const updated = { ...habit, ...updates };
    if (user) await saveHabitToCloud(updated);
    else setHabits(prev => prev.map(h => h.id === id ? updated : h));
    if (statsModalHabit && statsModalHabit.id === id) setStatsModalHabit(prev => prev ? { ...prev, ...updates } : null);
  };

  const handleSaveJournal = async (entry: JournalEntry) => {
    const entryWithUser = { ...entry, userId: user ? user.uid : undefined };
    if (user) await saveJournalToCloud(entryWithUser);
    else setJournalEntries(prev => {
          const filtered = prev.filter(e => e.date !== entry.date);
          return [...filtered, entryWithUser];
        });
  };

  const handleDeleteJournal = async (date: string) => {
      if (user) await deleteJournalFromCloud(user.uid, date);
      else setJournalEntries(prev => prev.filter(e => e.date !== date));
  };

  const handleReorder = (reordered: Habit[]) => {
      const updated = reordered.map((h, idx) => ({ ...h, order: idx }));
      if (user) updated.forEach(h => saveHabitToCloud(h));
      else setHabits(updated);
  };

  const handleResetLog = async (dateStr: string) => {
      if (statsModalHabit) {
          const updatedHabit = { ...statsModalHabit, history: { ...statsModalHabit.history, [dateStr]: undefined } as any };
          if (user) await saveHabitToCloud(updatedHabit);
          else setHabits(prev => prev.map(h => h.id === updatedHabit.id ? updatedHabit : h));
          setStatsModalHabit(updatedHabit);
      }
  };

  const handleCarryOver = async () => {
      const today = formatDate(new Date());
      if (user) {
          const promises = missedHabits.map(h => {
               const updated = { ...h, temporaryDueDates: [...(h.temporaryDueDates || []), today] };
              return saveHabitToCloud(updated);
          });
          await Promise.all(promises);
      } else {
          setHabits(prev => prev.map(h => {
              if (missedHabits.find(m => m.id === h.id)) {
                  return { ...h, temporaryDueDates: [...(h.temporaryDueDates || []), today] };
              }
              return h;
          }));
      }
      setShowMissedModal(false);
  };

  const existingCategories = Array.from(new Set(habits.map(h => h.category)));

  return (
    <div className={`min-h-screen bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 pb-28 transition-colors duration-300`}>
      <Confetti trigger={confettiTrigger} />
      <header className="bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-20 transition-all shadow-sm">
        <div className="max-w-3xl mx-auto px-4 py-3">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center text-white font-bold">HM</div>
                    <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-indigo-600 to-purple-600 hidden sm:block">HabitMind</h1>
                </div>
                <div className="flex items-center gap-3">
                    <div className="flex flex-col items-end">
                         <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Rank {level}</span>
                         <span className="text-sm font-bold text-slate-800 dark:text-white leading-none">{getRankName(level)}</span>
                    </div>
                    <div className="relative w-10 h-10 flex items-center justify-center">
                         <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 36 36">
                            <path className="text-slate-100 dark:text-slate-800" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="currentColor" strokeWidth="3" />
                            <path className="text-indigo-500 transition-all duration-1000" strokeDasharray={`${progress}, 100`} d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="currentColor" strokeWidth="3" />
                         </svg>
                         <div className="absolute inset-0 flex items-center justify-center"><RankEmblem level={level} className="w-6 h-6" /></div>
                    </div>
                </div>
                <div className="flex items-center gap-1 pl-4 border-l border-slate-100 dark:border-slate-800">
                    <button onClick={() => setIsCloudModalOpen(true)} className={`p-2 rounded-full transition-colors flex items-center gap-2 ${user ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-400' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400'}`}><CloudIcon className="w-5 h-5" /></button>
                    <button onClick={() => setDarkMode(!darkMode)} className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">{darkMode ? '☀️' : '🌙'}</button>
                    {activeTab === 'habits' && <button onClick={() => setIsModalOpen(true)} className="md:hidden w-8 h-8 bg-indigo-600 text-white rounded-full flex items-center justify-center shadow-lg ml-1"><PlusIcon className="w-5 h-5" /></button>}
                </div>
            </div>
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-4 py-6 space-y-6">
        <div className="space-y-4">
             <div className="flex items-center justify-between">
                <button onClick={() => { const d = new Date(selectedDate); d.setDate(d.getDate() - 1); setSelectedDate(formatDate(d)); }} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-500">←</button>
                 <button onClick={() => setSelectedDate(formatDate(new Date()))} className="text-center transition-colors"><h2 className="text-xl font-bold dark:text-white">{selectedDate === formatDate(new Date()) ? 'Today' : new Date(selectedDate).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</h2></button>
                 <button onClick={() => { const d = new Date(selectedDate); d.setDate(d.getDate() + 1); setSelectedDate(formatDate(d)); }} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-500">→</button>
             </div>
             <HorizontalCalendar selectedDate={selectedDate} onSelectDate={setSelectedDate} habits={habits} />
        </div>
        {activeTab === 'habits' && (
          <div className="space-y-6 animate-fadeIn">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold dark:text-white text-slate-800">Your Habits</h2>
                <button onClick={() => setIsModalOpen(true)} className="hidden md:flex items-center gap-2 bg-slate-900 dark:bg-indigo-600 text-white px-4 py-2.5 rounded-xl hover:bg-slate-800"><PlusIcon className="w-5 h-5" /><span>New Habit</span></button>
              </div>
              <HabitList habits={habits} selectedDate={selectedDate} onUpdateHabit={handleUpdateHabitLog} onDelete={handleDeleteHabit} onArchive={handleToggleArchive} onReorder={handleReorder} onShowStats={setStatsModalHabit} onSkip={handleSkipRequest} />
          </div>
        )}
        {activeTab === 'stats' && ( <div className="animate-fadeIn"><h2 className="text-2xl font-bold dark:text-white mb-6">Analytics</h2><HabitStats habits={habits} /></div> )}
        {activeTab === 'journal' && ( <div className="animate-fadeIn"><JournalSection entries={journalEntries} onSaveEntry={handleSaveJournal} onDeleteEntry={handleDeleteJournal} selectedDate={selectedDate} onDateSelect={setSelectedDate} /></div> )}
      </main>
      <nav className="fixed bottom-0 left-0 right-0 bg-white dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 z-40 pb-safe">
        <div className="max-w-3xl mx-auto flex justify-around p-2">
            <button onClick={() => setActiveTab('habits')} className={`flex-1 p-2 rounded-xl flex flex-col items-center gap-1 transition-colors ${activeTab === 'habits' ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400 dark:text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-900'}`}><ListIcon className="w-6 h-6" /><span className="text-[10px] font-bold uppercase tracking-wide">Habits</span></button>
            <button onClick={() => setActiveTab('stats')} className={`flex-1 p-2 rounded-xl flex flex-col items-center gap-1 transition-colors ${activeTab === 'stats' ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400 dark:text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-900'}`}><ActivityIcon className="w-6 h-6" /><span className="text-[10px] font-bold uppercase tracking-wide">Stats</span></button>
            <button onClick={() => setActiveTab('journal')} className={`flex-1 p-2 rounded-xl flex flex-col items-center gap-1 transition-colors ${activeTab === 'journal' ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400 dark:text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-900'}`}><BookIcon className="w-6 h-6" /><span className="text-[10px] font-bold uppercase tracking-wide">Journal</span></button>
        </div>
      </nav>
      <AddHabitModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} onAdd={handleAddHabit} existingCategories={existingCategories} />
      {statsModalHabit && <HabitStatsModal habit={statsModalHabit} onClose={() => setStatsModalHabit(null)} onResetLog={handleResetLog} onUpdateConfig={handleUpdateConfig} existingCategories={existingCategories} />}
      <CloudModal isOpen={isCloudModalOpen} onClose={() => setIsCloudModalOpen(false)} user={user} habits={habits} journal={journalEntries} />
      {showMissedModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
              <div className="relative bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-md w-full shadow-2xl">
                  <h3 className="text-xl font-bold mb-2 dark:text-white">Missed yesterday?</h3>
                  <p className="text-slate-500 mb-4">You missed {missedHabits.length} habits yesterday. Would you like to schedule them for today so you can catch up?</p>
                  <div className="flex gap-3"><button onClick={() => setShowMissedModal(false)} className="flex-1 py-3 text-slate-500 font-medium">Ignore</button><button onClick={handleCarryOver} className="flex-1 py-3 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700">Schedule for Today</button></div>
              </div>
          </div>
      )}
      <SkipReasonModal isOpen={!!skipModalHabitId} onClose={() => setSkipModalHabitId(null)} onConfirm={handleConfirmSkip} habitTitle={habits.find(h => h.id === skipModalHabitId)?.title || ''} recentReasons={recentSkipReasons} />
    </div>
  );
};
export default App;