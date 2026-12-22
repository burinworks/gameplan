import { createContext, useContext } from 'react';

export const PortalHost = createContext<HTMLElement | null>(null);

export function usePortalHost(): HTMLElement {
  return useContext(PortalHost) ?? document.body;
}

export interface HostFrame {
  left: number;
  top: number;
  scale: number;
  width: number;
  height: number;
}

export function hostFrame(host: HTMLElement): HostFrame {
  if (host === document.body) return { left: 0, top: 0, scale: 1, width: document.documentElement.clientWidth || window.innerWidth, height: window.innerHeight };
  const r = host.getBoundingClientRect();
  const scale = host.offsetWidth > 0 && r.width > 0 ? r.width / host.offsetWidth : 1;
  return { left: r.left, top: r.top, scale, width: host.offsetWidth, height: host.offsetHeight };
}
