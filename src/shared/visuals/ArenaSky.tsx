import { memo, useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

const colors = {
  colosseum: ['#151732', '#914658', '#ffbe73'],
  sanctuary: ['#061a39', '#116278', '#80f3da'],
  library: ['#211634', '#673b79', '#ffd387'],
} as const;

const stars = Array.from({ length: 58 }, (_, i) =>
  `M${(i * 137) % 400} ${(i * i * 13 + 17) % 105}h${i % 4 ? 1 : 2}`
).join(' ');

export const ArenaSky = memo(function ArenaSky({ theme }: { theme: keyof typeof colors }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [night, horizon, light] = colors[theme];
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 400 200" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id + 'sky'} x1="0%" y1="0%" x2="0%" y2="70%">
            <Stop offset="0" stopColor={night} />
            <Stop offset="1" stopColor={horizon} />
          </LinearGradient>
          <RadialGradient id={id + 'halo'}>
            <Stop offset="0" stopColor={light} stopOpacity={0.65} />
            <Stop offset="1" stopColor={light} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={400} height={200} fill={`url(#${id}sky)`} />
        <Path d={stars} stroke="#fff5cf" opacity={0.7} />
        <Circle cx={200} cy={76} r={68} fill={`url(#${id}halo)`} />
        <Circle cx={200} cy={76} r={19} fill={light} />
        <Circle cx={200} cy={76} r={26} stroke={light} strokeWidth={0.6} fill="none" />
        <Path fill={night} opacity={0.48} d="M0 60L35 81 62 68 106 97 144 72 182 99 223 87 253 99 294 73 320 86 352 63 400 80V200H0Z" />
        <Path fill={night} d="M0 86L75 116 98 99 162 120 213 106 251 117 301 91 336 109 400 77V200H0Z" />
        {theme === 'library' ? (
          <Path fill={night} fillRule="evenodd" d="M0 0H400V150H0Z M145 145V82Q145 45 200 22Q255 45 255 82V145Z M30 145V80Q30 49 80 30Q130 49 130 80V145Z M270 145V80Q270 49 320 30Q370 49 370 80V145Z" stroke={light} strokeWidth={1} />
        ) : theme === 'colosseum' ? (
          <Path fill={night} d="M0 40L154 104V130H0Z M400 40L246 104V130H400Z" stroke={light} strokeWidth={1} />
        ) : (
          <Path d="M0 61Q90 134 200 84T400 65" stroke={light} strokeWidth={9} opacity={0.18} fill="none" />
        )}
        <Ellipse cx={200} cy={169} rx={206} ry={46} fill={night} stroke={light} strokeWidth={1} />
      </Svg>
    </View>
  );
});
