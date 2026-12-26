// signatureStore.ts - The user's saved signatures (newest first, at most 5), kept on this
// phone only. They are never uploaded and are removed with the account's local data.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Signature } from '../services/signature';

const MAX_SIGNATURES = 5;

type SignatureState = {
  signatures: Signature[];
  add: (signature: Signature) => void;
  remove: (id: string) => void;
  clear: () => void;
};

export const useSignatureStore = create<SignatureState>()(
  persist(
    (set) => ({
      signatures: [],
      add: (signature) => set((s) => ({ signatures: [signature, ...s.signatures].slice(0, MAX_SIGNATURES) })),
      remove: (id) => set((s) => ({ signatures: s.signatures.filter((x) => x.id !== id) })),
      clear: () => set({ signatures: [] }),
    }),
    { name: 'owl-signatures', version: 1, storage: createJSONStorage(() => AsyncStorage) },
  ),
);
