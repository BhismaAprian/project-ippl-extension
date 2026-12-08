'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';

export type UserPersonaRole = 'seller' | 'buyer';

interface RoleContextValue {
  role: UserPersonaRole;
  setRole: (next: UserPersonaRole) => void;
}

const ROLE_STORAGE_KEY = 'si_web_role_v1';

const RoleContext = createContext<RoleContextValue>({
  role: 'seller',
  setRole: () => {}
});

export function RoleProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [role, setRoleState] = useState<UserPersonaRole>('seller');

  useEffect(() => {
    if (
      pathname.startsWith('/seller') ||
      pathname.startsWith('/riset-') ||
      pathname.startsWith('/insight-ai')
    ) {
      setRoleState('seller');
      return;
    }
    if (pathname.startsWith('/assistant')) {
      setRoleState('buyer');
      return;
    }
    try {
      const saved = window.localStorage.getItem(ROLE_STORAGE_KEY);
      if (saved === 'buyer' || saved === 'seller') {
        setRoleState(saved);
      }
    } catch {
      // Gunakan default seller
    }
  }, [pathname]);

  function setRole(next: UserPersonaRole) {
    setRoleState(next);
    try {
      window.localStorage.setItem(ROLE_STORAGE_KEY, next);
    } catch {
      // Abaikan error storage
    }
  }

  return (
    <RoleContext.Provider value={{ role, setRole }}>
      {children}
    </RoleContext.Provider>
  );
}

export function useUserRole(): RoleContextValue {
  return useContext(RoleContext);
}
