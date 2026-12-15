// useTaskGate.ts - Daily task limit at the point of use. Screens call
//   if (!ensureTask()) return;   before a processing action starts, and
//   taskDone();                  after it produced its result (failures never cost a task).
// When today's free tasks are used up, ensureTask() opens the Owl Pro screen with the
// "limit reached" note instead. Browsing, viewing, searching and organising never call this.
import { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { errorFeedback } from '../services/haptics';
import { useUsageStore } from '../store/usageStore';

export function useTaskGate() {
  const navigation = useNavigation();

  const ensureTask = useCallback((): boolean => {
    if (useUsageStore.getState().canStart()) return true;
    errorFeedback();
    navigation.navigate('Paywall', { reason: 'limit' });
    return false;
  }, [navigation]);

  const taskDone = useCallback((): void => {
    // Reporting runs in the background and never throws (offline tasks are sent later).
    void useUsageStore.getState().record();
  }, []);

  return { ensureTask, taskDone };
}
