import type { ReactNode } from 'react';

export type PanelVariant = 'slab' | 'banner' | 'crest' | 'tag';

interface HandDrawnPanelProps {
  variant?: PanelVariant;
  fill?: string;
  stroke?: string;
  className?: string;
  children: ReactNode;
}

const CLIP_PATHS: Record<PanelVariant, string> = {
  slab: 'polygon(10px 0%, calc(100% - 14px) 2px, 100% 12px, calc(100% - 3px) calc(100% - 10px), calc(100% - 12px) 100%, 8px calc(100% - 2px), 0% calc(100% - 12px), 3px 9px)',
  banner: 'polygon(6px 2px, calc(100% - 16px) 0%, 100% 50%, calc(100% - 14px) 100%, 4px calc(100% - 3px), 0% calc(100% - 14px))',
  crest: 'polygon(16px 0%, calc(100% - 16px) 0%, 100% 18px, calc(100% - 4px) calc(100% - 16px), calc(100% - 20px) 100%, 20px 100%, 4px calc(100% - 16px), 0% 18px)',
  tag: 'polygon(8px 0%, calc(100% - 6px) 3px, 100% calc(100% - 8px), calc(100% - 10px) 100%, 0% calc(100% - 4px), 3px 8px)',
};

export function HandDrawnPanel({
  variant = 'slab',
  fill = 'rgba(43, 35, 30, 0.92)',
  stroke = '#1F1814',
  className = '',
  children,
}: HandDrawnPanelProps) {
  const clipPath = CLIP_PATHS[variant];

  return (
    <div
      className={`relative ${className}`}
      style={{
        filter: 'drop-shadow(0 4px 0 rgba(20, 16, 14, 0.85))',
      }}
    >
      {/* Thick outer ink silhouette */}
      <div
        className="p-[3px]"
        style={{
          backgroundColor: stroke,
          clipPath,
        }}
      >
        {/* Inner parchment/stone fill */}
        <div
          className="relative"
          style={{
            backgroundColor: fill,
            clipPath,
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
