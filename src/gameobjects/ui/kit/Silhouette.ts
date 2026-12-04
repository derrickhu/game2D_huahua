/**
 * 未解锁物品剪影：只用 Sprite.tint（批处理顶点色），不走 filter / RenderTexture，
 * 微信真机与 Tap/华为守卫宿主都安全。
 */
import * as PIXI from 'pixi.js';

const SILHOUETTE_TINT = 0x3a2a33;
const SILHOUETTE_ALPHA = 0.32;

export function applySilhouette(sprite: PIXI.Sprite, alpha: number = SILHOUETTE_ALPHA): PIXI.Sprite {
  sprite.tint = SILHOUETTE_TINT;
  sprite.alpha = alpha;
  return sprite;
}

/**
 * 按最长边 `maxSide` 等比缩放、居中锚点的剪影精灵。
 * 贴图未就绪（null / 宽为 0）时返回 null，调用方保留原有「?」占位。
 */
export function createSilhouetteSprite(
  texture: PIXI.Texture | null | undefined,
  maxSide: number,
  alpha?: number,
): PIXI.Sprite | null {
  if (!texture || !(texture.width > 0) || !(texture.height > 0)) return null;
  const sp = new PIXI.Sprite(texture);
  sp.anchor.set(0.5, 0.5);
  const s = Math.min(maxSide / texture.width, maxSide / texture.height);
  sp.scale.set(s);
  sp.eventMode = 'none';
  return applySilhouette(sp, alpha);
}
