import { Animated } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { GOLEM_IMPACT, HERO_IMPACT, type RpgSpellElement } from './CombatHud';

type Effect = RpgSpellElement | 'rock';

function Projectile({ effect }: { effect: Effect }) {
  if (effect === 'lightning_spear') {
    const arc = 'M0 36L46 23L39 35L93 28L85 41L125 29L119 36L180 30 M46 23L64 18L58 13L90 6 M85 41L105 50L100 54L129 64';
    return (
      <Svg width="100%" height={72} viewBox="0 0 180 72" preserveAspectRatio="none">
        <Path d={arc} stroke="#935CFF" strokeWidth={9} opacity={0.65} fill="none" />
        <Path d={arc} stroke="#E3CEFF" strokeWidth={4} fill="none" />
        <Path d={arc} stroke="#FFFFFF" strokeWidth={1.8} fill="none" />
      </Svg>
    );
  }
  if (effect === 'fire_arrow') return (
    <Svg width={76} height={72} viewBox="0 0 76 72">
      <Path fill="#FF4A19" d="M0 27L33 31L22 20L56 30L51 20L76 36L48 52L52 43L12 47L26 40Z" />
      <Path fill="#FFCC36" d="M12 34L46 34L39 29L68 36L39 43L46 38Z" />
      <Path fill="#FFF9C6" d="M24 36L56 33L65 36L56 39Z" />
    </Svg>
  );
  if (effect === 'frost_meteor') return (
    <Svg width={54} height={72} viewBox="0 0 54 72">
      <Path fill="#39A9EC" stroke="#C5FAFF" strokeWidth={2} d="M4 34L20 4L39 26L27 69Z M36 47L42 9L50 34Z" />
      <Path fill="#CCFFFF" d="M4 34L20 4L16 36L27 69Z M16 36L39 26L24 43Z" />
    </Svg>
  );
  return (
    <Svg width={60} height={72} viewBox="0 0 60 72">
      <Path fill="#4C2843" stroke="#FFAA54" strokeWidth={2} d="M4 32L19 14L42 19L54 43L39 60L14 55Z" />
      <Path fill="#9F5155" d="M4 32L19 14L42 19L28 33L14 55Z" />
      <Path fill="#FF914F" d="M19 14L24 30L41 36L27 37L14 55L21 33Z" />
    </Svg>
  );
}

export function SpellBurst({ effect, progress, width }: {
  effect: Effect; progress: Animated.Value; width: number;
}) {
  const rock = effect === 'rock';
  const bolt = effect === 'lightning_spear';
  const ice = effect === 'frost_meteor';
  const contact = rock ? GOLEM_IMPACT / (GOLEM_IMPACT + 180) : HERO_IMPACT / (HERO_IMPACT + 220);
  const startX = width * (rock ? 0.75 : ice ? 0.66 : 0.25);
  const endX = width * (rock || bolt ? 0.25 : 0.75);
  const size = bolt ? width / 2 : ice ? 54 : rock ? 60 : 76;
  return (
    <Animated.View pointerEvents="none" style={{
      position: 'absolute', top: '50%', marginTop: -36, width: size,
      left: bolt ? startX : startX - size / 2,
      opacity: bolt ? progress.interpolate({
        inputRange: [0, 0.45, 0.51, 0.66, 0.72, 0.8, 1], outputRange: [0, 0, 1, 0, 1, 0.8, 0],
      }) : progress.interpolate({ inputRange: [0, 0.12, contact, 1], outputRange: [0, 1, 1, 0] }),
      transform: [
        { translateX: progress.interpolate({ inputRange: [0, contact, 1], outputRange: [0, endX - startX, endX - startX] }) },
        { translateY: progress.interpolate({ inputRange: [0, contact / 2, contact, 1],
          outputRange: ice ? [-95, -70, 0, 8] : bolt ? [0, 0, 0, 0] : [0, rock ? -42 : -17, 0, 0] }) },
        { scale: progress.interpolate({ inputRange: [0, contact, 1], outputRange: [0.72, 1, bolt ? 1 : 1.48] }) },
        { rotate: progress.interpolate({ inputRange: [0, contact], outputRange: rock ? ['0deg', '210deg'] :
          ice ? ['-12deg', '-12deg'] : bolt ? ['0deg', '0deg'] : ['-19deg', '19deg'], extrapolate: 'clamp' }) },
      ],
    }}>
      <Projectile effect={effect} />
    </Animated.View>
  );
}
