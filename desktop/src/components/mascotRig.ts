import type {Pose} from './rigMotion';

// The moving foot touches down as the passing phase changes sign. Waiting for
// real displacement also keeps preview walks and a stalled window silent.
export function footContacts() {
  let side = 0;
  return (passing?:number) => {
    if (passing === undefined) { side = 0; return false; }
    if (Math.abs(passing) < .04) return false;
    const next = Math.sign(passing);
    const landed = side !== 0 && side !== next;
    side = next;
    return landed;
  };
}

/** Look over the ledge after settling, then occasionally check the other side. */
export function edgePeek(pose:Pose, seconds:number) {
  const phase = (seconds % 18 - .8) / 2.7;
  if (phase <= 0 || phase >= 1 || pose.asleep || pose.near) return false;
  const direction = Math.floor(seconds / 18) % 2 ? 1 : -1;
  const lean = Math.sin(Math.PI * phase) ** 2;
  pose.x += (.82 * direction - pose.x) * lean;
  pose.y += (.94 - pose.y) * lean;
  pose.angle += direction * .17 * lean;
  pose.nod += 9 * lean;
  return true;
}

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
