import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';

// A static duel for reduced motion and devices without WebGL.
export function ArenaFallback() {
  return (
    <View pointerEvents="none" style={styles.stage}>
      <Svg width="42%" height="100%" viewBox="0 0 120 116">
        <Ellipse cx={55} cy={107} rx={44} ry={7} fill="#100D29" opacity={0.75} />
        <Path d="M53 52L77 62L79 82L91 102L53 108L12 102L32 78L37 57Z" fill="#373274" stroke="#151534" strokeWidth={4} />
        <Path d="M46 61L55 69L49 91L31 100L21 99L38 82Z" fill="#695DCA" />
        <Path d="M67 59L64 85L77 103L55 104L54 78Z" fill="#FFE6AD" />
        <Path d="M34 43L49 30L79 42L76 59L61 68L41 60Z" fill="#211F49" stroke="#151534" strokeWidth={3} />
        <Path d="M31 33L53 4L78 12L61 17L75 38L94 49L52 44L13 49Z" fill="#5145AF" stroke="#191641" strokeWidth={4} />
        <Path d="M32 32L72 29L76 37L26 38Z M51 58L78 59L62 65Z" fill="#FFB539" />
        <Path d="M56 46L62 51L56 55Z M70 46L74 51L69 55Z" fill="#94F8FF" />
        <Path d="M89 104L99 32M93 39L87 24L99 13L110 26L102 36Z" fill="none" stroke="#FCC475" strokeWidth={4} />
        <Circle cx={99} cy={26} r={6} fill="#82F6FF" />
        <Path d="M72 66L90 63L95 72L73 82Z" fill="#665BC9" stroke="#201B48" strokeWidth={3} />
      </Svg>
      <Svg width="42%" height="100%" viewBox="0 0 120 116">
        <Ellipse cx={61} cy={107} rx={50} ry={7} fill="#100D29" opacity={0.75} />
        <Path d="M31 65L54 68L49 102L18 104L18 94L30 88Z M67 66L89 68L95 93L104 98L101 106L67 104Z"
          fill="#403552" stroke="#201932" strokeWidth={4} />
        <Path d="M20 34L47 23L74 23L96 35L86 69L55 85L27 65Z" fill="#342B46" stroke="#151327" strokeWidth={4} />
        <Path d="M26 37L54 46L85 32L71 58L56 72L42 58Z" fill="#FC612D" />
        <Path d="M44 48L64 48L54 61Z" fill="#FFE88B" />
        <Path d="M37 14L58 3L76 13L72 31L52 41L38 31Z" fill="#514562" stroke="#1D1731" strokeWidth={4} />
        <Path d="M38 18L51 23L69 17L62 28L46 29Z" fill="#FFAD41" />
        <Path d="M4 39L22 26L35 37L26 56L8 59Z M4 64L23 57L31 73L19 87L2 80Z M83 36L98 23L115 34L110 56L90 53Z M88 63L106 55L119 72L105 91L89 83Z"
          fill="#514663" stroke="#201A33" strokeWidth={4} />
        <Path d="M7 40L21 31L30 38L18 37Z M86 36L99 26L111 35L101 32Z M94 60L101 72L111 68L102 81Z" fill="#FF8B50" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { position: 'absolute', top: 48, bottom: 38, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-around' },
});
