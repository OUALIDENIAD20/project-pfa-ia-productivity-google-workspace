import { create } from 'zustand';

interface User {
  name: string;
  email: string;
  avatar: string;
}

interface AppState {
  user: User;
  isSidebarOpen: boolean;
  toggleSidebar: () => void;
  setUser: (user: User) => void;
}

export const useStore = create<AppState>((set) => ({
  user: {
    name: 'Souhaila Belaidi',
    email: 'project.souha@gmail.com',
    avatar: '',
  },
  isSidebarOpen: true,
  toggleSidebar: () => set((state) => ({ isSidebarOpen: !state.isSidebarOpen })),
  setUser: (user) => set({ user }),
}));
