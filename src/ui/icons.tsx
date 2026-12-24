import type { ReactNode } from 'react';
const make = (body: ReactNode) =>
  function Icon({ size = 24, className }: { size?: number; className?: string }) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
        {body}
      </svg>
    );
  };
export const Back = make(<path d="M15 5l-7 7 7 7" />);
export const Close = make(<path d="M6 6l12 12M18 6L6 18" />);
export const Plus = make(<path d="M12 5v14M5 12h14" />);
export const Minus = make(<path d="M5 12h14" />);
export const Search = make(<><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>);
export const List = make(<path d="M8.5 6.5H20M8.5 12H20M8.5 17.5H20M4 6.5h.01M4 12h.01M4 17.5h.01" />);
export const Letters = make(<path d="M3 18L8 6l5 12M4.7 14h6.6M20.5 18v-5a2.75 2.75 0 0 0-5.2-1.2M20.5 14.2c-3.8 0-5.7.7-5.7 2.2 0 2.4 4.4 2.2 5.7-.4" />);
export const Speaker = make(<><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" /><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" /></>);
export const Pen = make(<path d="M5 19l1-4L16.5 4.5a1.8 1.8 0 0 1 2.6 0l.4.4a1.8 1.8 0 0 1 0 2.6L9 18z" />);
export const Dots = make(<path d="M12 5.5h.01M12 12h.01M12 18.5h.01" strokeWidth="2.6" />);
export const Trash = make(<path d="M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7M10.3 10.5v5.5M13.7 10.5v5.5" />);
export const Check = make(<path d="M5 12.5l4.5 4.5L19 7.5" />);
export const Moon = make(<path d="M19.5 14A8 8 0 0 1 10 4.5 8 8 0 1 0 19.5 14z" />);
export const Copy = make(<><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.500 6v8A1.500 1.500 0 0 0 6 15.500h2.500" /></>);
export const BookOpen = make(<path d="M12 6.500C10 5 7 4.500 3.500 4.500v13C7 17.500 10 18 12 19.500c2-1.500 5-2 8.500-2v-13C17 4.500 14 5 12 6.500zM12 6.500v13" />);
export const Voice = make(<><circle cx="12" cy="8" r="3.500" /><path d="M5 19.500c.8-3.500 3.500-5.500 7-5.500s6.200 2 7 5.500" /></>);
const solid = (d: string) =>
  function Icon({ size = 24 }: { size?: number }) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d={d} />
      </svg>
    );
  };
export const Play = solid('M8 5.200v13.600a.8.8 0 0 0 1.200.7l10.800-6.800a.8.8 0 0 0 0-1.400L9.200 4.500a.8.8 0 0 0-1.200.7z');
export const Pause = solid('M7 5h3.200v14H7zM13.800 5H17v14h-3.200z');
export const Next = solid('M6 6.200v11.600a.7.7 0 0 0 1.100.6L15 13v5h2.400V6H15v5L7.100 5.600A.7.7 0 0 0 6 6.200z');
export const Prev = solid('M18 6.200v11.600a.7.7 0 0 1-1.100.6L9 13v5H6.600V6H9v5l7.900-5.400a.7.7 0 0 1 1.100.6z');
export function Ribbon({ on, size = 24 }: { on: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden>
      <path d="M7 4.500h10v15l-5-3.800-5 3.800z" />
    </svg>
  );
}
