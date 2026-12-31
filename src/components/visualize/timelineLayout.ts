/**
 * 电脑上播放按钮叠在图的右上角，是固定像素（右边 4px + 宽 32px + 4px 空隙）；图却跟着
 * 容器缩放。换算成画布单位，好让时间轴在它左边结束。
 */
export function playButtonRoom(canvasW: number, renderedW: number): number {
  return renderedW > 0 ? (40 * canvasW) / renderedW : 0;
}
