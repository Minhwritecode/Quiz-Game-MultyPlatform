import { memo } from 'react';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { getDecorativeSvgProps } from '@/shared/svgProps';

const ink = '#183469';
const amber = '#F4B74D';

// A reed pen over an open codex, with a desert horizon behind it.
export const NotebookArt = memo(function NotebookArt({ size }: { size: number }) {
  const safeSize = Number.isFinite(size) && size > 0 ? size : 0;
  if (safeSize === 0) return null;
  return (
    <Svg width={safeSize} height={safeSize * 0.88} viewBox="0 0 240 212" {...getDecorativeSvgProps()}>
      <Circle cx={124} cy={101} r={81} fill="#FFE6AF"/>
      <Circle cx={124} cy={101} r={90} stroke="#C89342" strokeDasharray="2 5" fill="none"/>
      <Circle cx={82} cy={78} r={24} fill={amber}/>
      <Path d="M28 131L89 66L142 134M103 129L150 88L209 134" fill="#E7A660"/>
      <Path d="M16 132L89 66L74 130M92 129L150 88L134 134" fill="#FCD48B"/>
      <Path d="M31 88q17-6 27 0h-27M154 57q14-12 36 0Z" fill="#FFF9EA"/>
      <Path d="M34 66q6-2 10 3q1-6 9-8M56 50q5-2 8 2q1-4 7-6" fill="none" stroke={ink} strokeWidth={2}/>
      <Ellipse cx={121} cy={184} rx={90} ry={9} fill={ink} opacity={0.13}/>
      <G stroke={ink} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round">
        <Path d="M13 141L35 108L121 125L201 107L226 148L139 181Q124 195 108 182Z" fill="#2855AC"/>
        <Path d="M20 140L39 103Q81 97 120 121Q155 97 197 103L217 146Q170 151 124 179Q71 149 20 146Z" fill="#E6BC80"/>
        <Path d="M21 139L42 98Q82 93 120 120Q156 95 193 98L216 140Q167 140 124 173Q73 139 21 139Z" fill="#FFFBEB"/>
        <Path d="M120 120L124 170" fill="none"/>
        <Path d="M76 138L62 169L74 167L80 175L92 145Z" fill="#D66343" strokeWidth={1.8}/>
        <Path d="M51 111Q80 110 104 125M47 120Q77 120 104 134M43 129Q70 129 100 144M151 135L190 120M148 145L194 129" strokeWidth={2} opacity={0.46} fill="none"/>
        <Path d="M131 142Q131 99 147 76L152 84L153 65Q173 35 218 13L204 58L183 66L198 68Q187 97 155 113L147 110L149 117Z" fill="#3465B5"/>
        <Path d="M132 139Q159 78 218 13Q216 58 204 58L183 66L198 68Q187 97 155 113L147 110L149 117Z" fill="#173F88" strokeWidth={1.5}/>
        <Path d="M127 151Q154 87 206 29" stroke="#F9C45F" strokeWidth={4} fill="none"/>
      </G>
      <Path d="M111 39l4 10 10 4-10 4-4 11-4-11-10-4 10-4ZM219 89l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" fill={amber} stroke={ink} strokeWidth={1.5}/>
    </Svg>
  );
});

const bindings = ['#24478A', '#9B4632', '#21675F', '#554480', '#814E18'];

export function BookSpine({ subject }: { subject: string }) {
  // FNV-1a keeps the cover stable across library filters and reordering.
  const hash = Array.from(subject.normalize('NFC')).reduce(
    (h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261,
  );
  return (
    <Svg width={45} height={56} viewBox="0 0 45 56" {...getDecorativeSvgProps()}>
      <Rect x={2} y={4} width={40} height={50} rx={4} fill={ink}/>
      <Rect x={4} y={4} width={36} height={48} rx={3} fill="#FFF2D9"/>
      <Rect x={2} y={1} width={40} height={48} rx={4} fill={bindings[hash % bindings.length]}/>
      <Path d="M9 1V49" stroke="white" opacity={0.32}/>
      <Path d="M13 8H37M13 42H37M4 7H8M4 10H8M4 40H8M4 43H8" stroke={amber}/>
      <G transform={'rotate(' + (hash % 4) * 22.5 + ' 25 25)'} stroke="#FFDB90" fill="none">
        <Path d="M25 14L33 25L25 36L17 25ZM14 25L25 19L36 25L25 31Z"/>
        <Circle cx={25} cy={25} r={3} fill={amber}/>
      </G>
      <Path d="M30 47V56L33 53L36 56V47" fill={amber}/>
    </Svg>
  );
}
