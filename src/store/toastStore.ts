// toastStore.ts - A tiny queue-less toast: the latest message replaces the previous one.
// Call `showToast` from anywhere (also outside React) and <ToastHost /> renders it.
import { create } from 'zustand';
import { errorFeedback } from '../services/haptics';

export type ToastKind = 'info' | 'success' | 'error';

export type Toast = { id: number; message: string; kind: ToastKind };

type ToastState = {
  toast: Toast | null;
  show: (message: string, kind?: ToastKind) => void;
  hide: (id: number) => void;
};

let nextId = 1;

export const useToastStore = create<ToastState>()((set, get) => ({
  toast: null,
  show: (message, kind = 'info') => set({ toast: { id: nextId++, message, kind } }),
  // Only hide if the toast is still the one that asked; a newer toast stays visible.
  hide: (id) => {
    if (get().toast?.id === id) set({ toast: null });
  },
}));

export const showToast = (message: string, kind: ToastKind = 'info'): void => {
  // Errors also buzz, so a failed action is noticed even without reading the toast.
  if (kind === 'error') errorFeedback();
  useToastStore.getState().show(message, kind);
};
