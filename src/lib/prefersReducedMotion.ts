/** 系统设置里打开了「减弱动态效果」。每次用的时候现查，用户可以随时改 */
export function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}
