import { memo, useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';

interface HealthBarProps {
  hp: number;
  max?: number;
  enemy?: boolean;
  delay?: number;
  reduceMotion?: boolean;
  compact?: boolean;
}

export const HealthBar = memo(function HealthBar({
  hp, max = 100, enemy = false, delay = 0, reduceMotion = false, compact = false,
}: HealthBarProps) {
  const fraction = Math.max(0, Math.min(1, hp / Math.max(1, max)));
  const [fill] = useState(() => new Animated.Value(fraction));
  const [trail] = useState(() => new Animated.Value(fraction));
  const [kick] = useState(() => new Animated.Value(0));
  const previous = useRef(fraction);
  const [shown, setShown] = useState(hp);

  useEffect(() => {
    const loss = previous.current - fraction;
    previous.current = fraction;
    if (reduceMotion || loss <= 0) {
      setShown(hp);
      fill.setValue(fraction);
      trail.setValue(fraction);
      kick.setValue(0);
      return;
    }
    const timer = setTimeout(() => {
      setShown(hp);
      kick.setValue(Math.min(1, 0.55 + loss));
      Animated.parallel([
        Animated.timing(fill, { toValue: fraction, duration: 225, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(trail, { toValue: fraction, delay: 210, duration: 385, useNativeDriver: true }),
        Animated.timing(kick, { toValue: 0, duration: 310, easing: Easing.linear, useNativeDriver: true }),
      ]).start();
    }, delay);
    return () => {
      clearTimeout(timer);
      fill.stopAnimation();
      trail.stopAnimation();
      kick.stopAnimation();
    };
  }, [hp, fraction, delay, reduceMotion, fill, trail, kick]);

  const color = shown <= max * 0.25 ? '#FF425E' : shown <= max * 0.55 ? '#FFB832' : enemy ? '#FB7185' : '#24D69B';
  const origin = enemy ? 'right' : 'left';
  return (
    <Animated.View accessible accessibilityRole="progressbar" accessibilityLabel={`${hp} / ${max} HP`} aria-valuemin={0} aria-valuemax={max} aria-valuenow={hp}
      accessibilityValue={{ min: 0, max, now: hp }}
      style={[styles.track, compact && styles.compact, { transform: [
        { translateX: kick.interpolate({ inputRange: [0, 0.3, 0.6, 0.85, 1], outputRange: [0, 1, -2, 3, 0] }) },
        { scaleY: kick.interpolate({ inputRange: [0, 0.45, 1], outputRange: [1, 1.14, 0.88] }) },
      ] }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#FFE7AC', transformOrigin: origin, transform: [{ scaleX: trail }] }]} />
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: color, transformOrigin: origin, transform: [{ scaleX: fill }] }]}>
        <View style={styles.gloss} />
      </Animated.View>
      {[25, 50, 75].map(mark => <View key={mark} style={[styles.tick, { left: `${mark}%` }]} />)}
      <Text numberOfLines={1} style={styles.value}>{compact ? shown : `${shown} / ${max}`}</Text>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  track: { width: '100%', height: 17, borderRadius: 6, overflow: 'hidden', backgroundColor: '#141731',
    borderWidth: 1, borderColor: '#647293', justifyContent: 'center', alignItems: 'center' },
  compact: { height: 15 },
  gloss: { height: '38%', backgroundColor: 'rgba(255,255,255,0.23)' },
  tick: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(13,19,42,0.38)' },
  value: { fontSize: 10, lineHeight: 12, fontWeight: '900', color: '#fff', fontVariant: ['tabular-nums'],
    textShadowColor: '#061426', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 }, includeFontPadding: false },
});
