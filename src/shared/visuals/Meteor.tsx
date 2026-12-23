import { memo, useEffect, useState } from 'react';
import Svg, { Path } from 'react-native-svg';
import { AppState } from 'react-native';
import { getDecorativeSvgProps } from '@/shared/svgProps';

type Point = [number, number, number];
const phi = (1 + Math.sqrt(5)) / 2;
const vertices: Point[] = [
  [-1,phi,0],[1,phi,0],[-1,-phi,0],[1,-phi,0],
  [0,-1,phi],[0,1,phi],[0,-1,-phi],[0,1,-phi],
  [phi,0,-1],[phi,0,1],[-phi,0,-1],[-phi,0,1],
];
const faces: Point[] = [
  [0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],
  [1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],
  [3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],
  [4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1],
];

// Project a rotating irregular icosahedron once. All lanes reuse the same
// geometry without allocating a WebGL context per answer.
const frames = Array.from({ length: 36 }, (_, index) => {
  const angle = index * Math.PI / 18;
  const points = vertices.map(([x,y,z], i): Point => {
    const radius = 0.91 + 0.12 * Math.sin(i * 17);
    const depth = z * Math.cos(angle) - x * Math.sin(angle);
    return [(x * Math.cos(angle) + z * Math.sin(angle)) * radius,
      (y * 0.94 - depth * 0.34) * radius, (y * 0.34 + depth * 0.94) * radius];
  });
  return faces.flatMap(([i,j,k], face) => {
    const a = points[i]!, b = points[j]!, c = points[k]!;
    const nx = (b[1]-a[1])*(c[2]-a[2]) - (b[2]-a[2])*(c[1]-a[1]);
    const ny = (b[2]-a[2])*(c[0]-a[0]) - (b[0]-a[0])*(c[2]-a[2]);
    const nz = (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]);
    if (nz <= 0) return [];
    const light = Math.max(0, (-0.58*nx + 0.72*ny + 0.38*nz) / Math.hypot(nx,ny,nz));
    const path = [a,b,c].map(([x,y,z]) => {
      const scale = 9 / (1 - z * 0.09);
      return (21 + x * scale).toFixed(1) + ',' + (31 - y * scale).toFixed(1);
    }).join('L');
    return [{ face, path: 'M' + path + 'Z', light }];
  });
});

export const Meteor = memo(function Meteor({ color, lane, paused }: {
  color: string; lane: number; paused: boolean;
}) {
  const [frame, setFrame] = useState(lane * 7);
  useEffect(() => {
    if (paused) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const update = (state: string) => {
      clearInterval(timer);
      if (state === 'active') timer = setInterval(() => setFrame(n => (n + 1) % frames.length), 110);
    };
    update(AppState.currentState ?? 'active');
    const listener = AppState.addEventListener('change', update);
    return () => { clearInterval(timer); listener.remove(); };
  }, [paused]);
  return (
    <Svg width={40} height={48} viewBox="0 0 42 50" {...getDecorativeSvgProps()}>
      <Path d="M5 29L8 7L15 17L19 0L27 17L33 8L37 31Z" fill={color} opacity={0.56} />
      {frames[frame]?.map(({ face, path, light }) => (
        <Path key={face} d={path} fill={light > 0.7 ? color : light > 0.26 ? '#485174' : '#1A1B35'}
          stroke={color} strokeWidth={face % 4 === 0 ? 1.3 : 0.42} />
      ))}
    </Svg>
  );
});
