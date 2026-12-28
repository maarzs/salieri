/** Read the composited pixel, so a moving hand is clickable and the gaps stay transparent. */
export function hitsRig(root: Element, x: number, y: number): boolean {
  const canvas = root.querySelector('canvas');
  if (!canvas || canvas.hidden) return !!root.querySelector('img')?.complete;
  const r = canvas.getBoundingClientRect();
  const u = Math.floor((x - r.left) * canvas.width / r.width);
  const v = Math.floor((y - r.top) * canvas.height / r.height);
  if (!(u >= 0 && v >= 0 && u < canvas.width && v < canvas.height)) return false;
  return (canvas.getContext('2d')?.getImageData(u, v, 1, 1).data[3] ?? 0) > 16;
}
