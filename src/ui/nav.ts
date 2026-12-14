import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';

export type Tab = 'draft' | 'heroes' | 'matchups' | 'history' | 'settings';
export const navStore = createStore<{ tab: Tab; setTab: (t: Tab) => void }>()((set) => ({ tab: 'draft', setTab: (tab) => set({ tab }) }));
export const useTab = () => useStore(navStore, (s) => s.tab);
export const goTab = (t: Tab) => navStore.getState().setTab(t);
