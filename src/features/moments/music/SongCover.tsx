import { useEffect, useState } from 'react';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';
import { Image, View } from 'react-native';
import { supabase } from '@/core/network/supabase';
import { Wash } from '../MomentArt';
import { themes } from '../moments';
import type { Song } from './catalog';
export function SongCover({ song, size = 52 }: { song: Song; size?: number }) {
  const [cover, setCover] = useState<string>();
  const [failed, setFailed] = useState(false);
  const colors = themes[song.tone] ?? themes[5];
  useEffect(() => {
    let alive = true;
    if (song.cover?.endsWith('.jpg') && song.track.startsWith('catalog:')) {
      void supabase?.storage
        .from('note-covers')
        .createSignedUrl(song.cover, 120)
        .then(({ data }) => {
          if (alive) setCover(data?.signedUrl);
        });
    }
    return () => {
      alive = false;
    };
  }, [song.cover, song.track]);
  const uri =
    song.track.startsWith('audius:') || song.cover?.startsWith('https://i.scdn.co/') ? song.cover : cover;
  if (uri && !failed && !song.track.startsWith('audius:'))
    return (
      <Image
        source={{ uri }}
        onError={() => setFailed(true)}
        style={{ width: size, height: size, borderRadius: song.track.startsWith('spotify:') ? 0 : 9 }}
      />
    );
  const seed = Array.from(song.track).reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 997, 0);
  const variant = seed % 5;
  const bright = colors[3];
  const dark = colors[2];
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.14, overflow: 'hidden' }}>
      <Wash from={bright} to={dark} />
      <View style={{ zIndex: 1 }}>
        <Svg viewBox="0 0 64 64" width={size} height={size}>
          {variant === 0 ? (
            <>
              <Circle cx="32" cy="32" r="29" fill="#11111e" fillOpacity={0.8} />
              {[26, 23, 20, 17, 14].map((r) => (
                <Circle
                  key={r}
                  cx="32"
                  cy="32"
                  r={r}
                  fill="none"
                  stroke="white"
                  strokeOpacity={0.2}
                  strokeWidth={0.6}
                />
              ))}
              <Circle cx="32" cy="32" r="11" fill={bright} />
              <Circle cx="32" cy="32" r="2" fill="#121224" />
              <Path d="M32 32L12 10L24 4Z M32 32L52 54L40 60Z" fill="#fff" opacity={0.12} />
            </>
          ) : variant === 1 ? (
            <>
              <Circle cx={18 + (seed % 28)} cy={21} r="11" fill="#fff6d2" />
              <Path d="M0 33Q12 47 38 34T70 30V70H0Z" fill={dark} />
              <Path d="M0 45Q18 34 40 46T68 48V67H0Z" fill={bright} />
              <Path d="M0 46Q18 35 40 47T68 49V67H0Z" fill="#11132c" opacity={0.56} />
            </>
          ) : variant === 2 ? (
            <>
              {Array.from({ length: 9 }, (_, i) => (
                <Ellipse
                  key={i}
                  cx="32"
                  cy="17"
                  rx={6 + (seed % 5)}
                  ry="14"
                  rotation={i * 40}
                  origin="32,32"
                  fill="#fff4f1"
                  fillOpacity={0.7}
                />
              ))}
              <Circle cx="32" cy="32" r="8" fill="#ffc456" />
            </>
          ) : variant === 3 ? (
            <>
              {Array.from({ length: 10 }, (_, i) => (
                <Path
                  key={i}
                  d={`M-5 ${i * 5} Q16 ${i * 8 + 10} 31 ${i * 6 + 9} T70 ${i * 4}`}
                  stroke="#fff"
                  strokeWidth={1 + i * 0.14}
                  strokeOpacity={0.78}
                  fill="none"
                />
              ))}
            </>
          ) : (
            <>
              <Circle cx="33" cy="30" r="23" fill={dark} opacity={0.72} />
              <Path
                d="M33 4 Q35 28 59 30 Q35 32 33 56 Q31 32 7 30 Q31 28 33 4M14 38Q15 47 23 48Q15 49 14 57Q13 49 5 48Q13 47 14 38"
                fill="#fffce3"
              />
              <Circle cx="51" cy="12" r="2" fill="#fff" />
            </>
          )}
        </Svg>
      </View>
      {uri && !failed && (
        <Image
          source={{ uri }}
          onError={() => setFailed(true)}
          style={{ position: 'absolute', top: 0, left: 0, width: size, height: size, zIndex: 2 }}
        />
      )}
    </View>
  );
}
