import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { Model3DErrorBoundary } from '@/shared/Model3DErrorBoundary';
import { grade, qualities, type Forge } from './forge';
import ForgeCanvas from './ForgeCanvas';

async function assetUrl(moduleId: number, mime: string) {
  const asset = Asset.fromModule(moduleId);
  if (Platform.OS === 'web') return asset.uri;
  const { localUri } = await asset.downloadAsync();
  if (!localUri) throw new Error('Missing forge asset');
  return 'data:' + mime + ';base64,' + await new File(localUri).base64();
}

function FlatForge({ game }: { game: Forge }) {
  const done = game.phase === 'done';
  const hot = game.phase !== 'heat' && !done;
  return (
    <Svg width="100%" height="100%" viewBox="0 0 360 210">
      <Rect width="360" height="210" fill="#282033" />
      <Circle cx="92" cy="118" r="88" fill="#544056" />
      <Circle cx="92" cy="118" r="69" fill="#CF4B23" />
      <Path d="M46 142L55 80L76 109L99 56L111 108L133 89L144 145Z" fill="#FFBD4B" />
      <Path d="M0 147H360V210H0Z" fill="#412938" />
      <Path d="M59 126H275L264 144L225 156L249 183H107L128 156L84 145Z" fill="#64718B" stroke="#EAA556" strokeWidth="4"/>
      {!done && <Path d="M177 67L314 109M182 36V108" stroke="#AF6140" strokeWidth="14" />}
      {!done && <Rect x="145" y={game.phase === 'strike' ? 62 : 37} width="78" height="51" fill="#445566" stroke="#FFBA57" strokeWidth="6" rx="5" />}
      <Path d="M92 109H276L321 117L276 125H92Z" fill={hot ? '#FFAB3D' : qualities[grade(game)]!.color}/>
      <Path d="M90 91V143M40 117H90" stroke="#FFE29B" strokeWidth="10" />
      {game.marks.map((hit, i) => <Circle key={i} cx={137+i*48} cy="117" r="5" fill={hit ? '#F5FFFF' : '#5C485A'} />)}
      <Rect y="190" width="360" height="20" fill={game.phase === 'cooling' ? '#8DE2FC' : '#1D667F'} />
    </Svg>
  );
}

export function ForgeStage({ game, reduced, paused, turn }: { game: Forge; reduced: boolean; paused: boolean; turn?: number }) {
  const [urls, setUrls] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    Promise.all([
      assetUrl(require('../../../assets/models/runeforge.glb'), 'model/gltf-binary'),
      assetUrl(require('../../../assets/models/forge-decoder.bin'), 'text/javascript'),
    ]).then(data => { if (active) setUrls(data); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  const flat = <FlatForge game={game} />;
  return (
    <View pointerEvents={turn === undefined ? 'none' : 'auto'} style={{ width: '100%', aspectRatio: 1.73, backgroundColor: '#201A2E' }}>
      <Model3DErrorBoundary fallback={flat}>
        {failed || !urls.length ? flat : (
          <ForgeCanvas model={urls[0]!} decoder={urls[1]!} phase={game.phase} marks={game.marks} turn={turn}
            reduced={reduced} paused={paused} failed={async () => setFailed(true)}
            dom={{ useExpoDOMWebView: false, scrollEnabled: false, style: StyleSheet.absoluteFill }} />
        )}
      </Model3DErrorBoundary>
    </View>
  );
}
