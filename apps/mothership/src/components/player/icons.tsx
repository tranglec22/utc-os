import type { ReactNode } from "react";

function Svg({ children, filled = false }: { children: ReactNode; filled?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className={filled ? "ic ic-fill" : "ic"}>
      {children}
    </svg>
  );
}

export const IconPlay = () => (<Svg filled><path d="M8 5.2v13.6L19 12z" /></Svg>);
export const IconPause = () => (<Svg filled><path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" /></Svg>);
export const IconNext = () => (<Svg filled><path d="M6 6l9 6-9 6zM16.5 6H19v12h-2.5z" /></Svg>);
export const IconPrev = () => (<Svg filled><path d="M18 6l-9 6 9 6zM7.5 6H5v12h2.5z" /></Svg>);
export const IconShuffle = () => (<Svg><path d="M3 7h3.5c4 0 5 10 9.5 10H21M3 17h3.5c1.6 0 2.7-1.2 3.7-2.8M21 7h-5c-1.6 0-2.7 1.2-3.7 2.8M18.5 4.5L21 7l-2.5 2.5M18.5 14.5L21 17l-2.5 2.5" /></Svg>);
export const IconRepeat = () => (<Svg><path d="M4 11V9a3 3 0 013-3h12M16 3l3 3-3 3M20 13v2a3 3 0 01-3 3H5M8 21l-3-3 3-3" /></Svg>);
export const IconUp = () => (<Svg><path d="M6 14l6-6 6 6" /></Svg>);
export const IconDown = () => (<Svg><path d="M6 10l6 6 6-6" /></Svg>);
export const IconClose = () => (<Svg><path d="M6 6l12 12M18 6L6 18" /></Svg>);
export const IconPlus = () => (<Svg><path d="M12 5v14M5 12h14" /></Svg>);
export const IconNote = () => (<Svg><path d="M9 18V6l10-2v12M9 18a2.5 2.5 0 11-2.5-2.5A2.5 2.5 0 019 18zm10-2a2.5 2.5 0 11-2.5-2.5A2.5 2.5 0 0119 16z" /></Svg>);
export const IconVolume = () => (<Svg><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11" /></Svg>);
