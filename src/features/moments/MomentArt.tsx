import { useId } from 'react';
import { Image, Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { themes } from './moments';

export function Wash({ from, to, halo = false }: { from: string; to: string; halo?: boolean }) {
  const id = 'wash' + useId().replace(/[^a-zA-Z0-9]/g, '');
  if (Platform.OS === 'web') {
    const backgroundImage = halo
      ? 'radial-gradient(ellipse at center, ' + from + '89 0%, ' + from + '38 52%, transparent 72%)'
      : 'linear-gradient(148deg, ' + from + ', ' + to + ')';
    return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundImage } as ViewStyle]} />;
  }
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          {halo ? (
            <RadialGradient id={id} cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor={from} stopOpacity={0.54} />
              <Stop offset=".52" stopColor={from} stopOpacity={0.22} />
              <Stop offset="1" stopColor={to} stopOpacity={0} />
            </RadialGradient>
          ) : (
            <LinearGradient id={id} x1="12%" y1="0%" x2="78%" y2="100%">
              <Stop offset="0" stopColor={from} />
              <Stop offset="1" stopColor={to} />
            </LinearGradient>
          )}
        </Defs>
        <Rect width="100%" height="100%" fill={'url(#' + id + ')'} />
      </Svg>
    </View>
  );
}

export function InstantFrame({ uri, theme, height }: { uri: string; theme: number; height: number }) {
  const colors = themes[theme] ?? themes[0];
  return (
    <View
      style={{
        width: '100%',
        height,
        backgroundColor: '#101013',
        borderRadius: 26,
        overflow: 'hidden',
        justifyContent: 'center',
      }}
    >
      {theme !== 0 && <Wash from={colors[1]} to={colors[2]} />}
      <Image
        source={{ uri }}
        accessibilityLabel="Ảnh Instant"
        resizeMode="contain"
        style={{
          width: '100%',
          height: '100%',
          borderRadius: theme ? 22 : 0,
          transform: [{ scale: theme ? 0.94 : 1 }],
        }}
      />
    </View>
  );
}
