/**
 * 呼吸提示动画（如「点击继续」）：缩放 + 透明度往返。
 * 目标被销毁或离开舞台（parent 为空）后自动停止，避免残留 Tween。
 */
import type * as PIXI from 'pixi.js';
import { TweenManager, Ease } from '@/core/TweenManager';

export interface BreathPulseOptions {
  minScale?: number;
  maxScale?: number;
  minAlpha?: number;
  maxAlpha?: number;
  /** 半周期（秒） */
  halfPeriod?: number;
}

function isAlive(target: PIXI.DisplayObject): boolean {
  return !target.destroyed && !!target.parent;
}

export function startBreathPulse(target: PIXI.DisplayObject, opts?: BreathPulseOptions): void {
  const minScale = opts?.minScale ?? 0.94;
  const maxScale = opts?.maxScale ?? 1.06;
  const minAlpha = opts?.minAlpha ?? 0.65;
  const maxAlpha = opts?.maxAlpha ?? 1;
  const half = opts?.halfPeriod ?? 0.7;
  const baseX = target.scale.x || 1;
  const baseY = target.scale.y || 1;

  const step = (grow: boolean): void => {
    if (!isAlive(target)) return;
    const s = grow ? maxScale : minScale;
    TweenManager.to({
      target: target.scale,
      props: { x: baseX * s, y: baseY * s },
      duration: half,
      ease: Ease.easeInOutQuad,
    });
    TweenManager.to({
      target,
      props: { alpha: grow ? maxAlpha : minAlpha },
      duration: half,
      ease: Ease.easeInOutQuad,
      onComplete: () => step(!grow),
    });
  };
  step(false);
}
