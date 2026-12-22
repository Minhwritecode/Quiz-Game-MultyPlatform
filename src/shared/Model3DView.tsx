import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, ViewStyle, ActivityIndicator, Text } from 'react-native';
import { WebView } from 'react-native-webview';
import { loadModelDataUri } from './modelLoader';

export type Model3DType =
  | 'survival'
  | 'battle'
  | 'match'
  | 'study'
  | 'character'
  | 'questEmblem'
  | 'splashMorph'
  | 'bossGolem'
  | 'archerBow'
  | 'royalScroll'
  | 'alchemyCauldrons';
export type Character3DAnimation = 'Idle' | 'Cast_Spell' | 'Hit_Reaction' | 'Victory_Dance';
export type Model3DActionEffect = 'idle' | 'attack' | 'hurt' | 'victory';

interface Model3DViewProps {
  model: Model3DType;
  style?: ViewStyle;
  height?: number;
  autoRotate?: boolean;
  interactive?: boolean;
  cameraOrbit?: string;
  animationName?: Character3DAnimation | string;
  actionEffect?: Model3DActionEffect;
  pulseTrigger?: number;
  autoplay?: boolean;
  showcase?: boolean;
  bossHeat?: 0 | 1 | 2;
}

export function Model3DView(props: Model3DViewProps) {
  return <ModelInstance key={props.model} {...props} />;
}

function ModelInstance({
  model,
  style,
  height = 240,
  autoRotate = true,
  interactive = true,
  cameraOrbit,
  animationName = 'Idle',
  autoplay = true,
  showcase = false,
  bossHeat,
}: Model3DViewProps) {
  const webviewRef = useRef<any>(null);
  const [modelDataUri, setModelDataUri] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let active = true;

    loadModelDataUri(model)
      .then((uri) => {
        if (active) setModelDataUri(uri);
      })
      .catch((err) => {
        if (active) {
          console.warn('[Model3DView] Error loading model:', err);
          setLoadError(true);
        }
      });

    return () => {
      active = false;
    };
  }, [model]);

  // Replay the current clip once the new model has loaded inside the WebView.
  const sendAnimation = React.useCallback(() => {
    webviewRef.current?.postMessage(JSON.stringify({ type: 'SET_ANIMATION', animationName, autoplay, bossHeat }));
  }, [animationName, autoplay, bossHeat]);

  useEffect(sendAnimation, [sendAnimation]);

  const html = useMemo(() => {
    const showcaseOrbit = model === 'archerBow' ? '-22deg 38deg 115%' : '-14deg 84deg 115%';
    const effectiveOrbit = cameraOrbit || (showcase ? showcaseOrbit : '0deg 75deg 100%');

    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=no">
  <script type="module" src="https://ajax.googleapis.com/ajax/libs/model-viewer/3.5.0/model-viewer.min.js"></script>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body {
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: transparent;
    }
    model-viewer {
      width: 100%;
      height: 100%;
      background-color: transparent;
      --poster-color: transparent;
    }
    .loading-indicator {
      display: flex;
      align-items: center;
      justify-content: center;
      height: 100%;
      color: #38BDF8;
      font-family: sans-serif;
      font-size: 13px;
    }
  </style>
</head>
<body>
  <model-viewer
    id="viewer"
    src="${modelDataUri}"
    ${autoRotate ? 'auto-rotate' : ''}
    ${interactive ? 'camera-controls' : ''}
    ${autoplay ? 'autoplay' : ''}
    camera-orbit="${effectiveOrbit}"
    shadow-intensity="${showcase ? 0.65 : 1.5}"
    exposure="${showcase ? 1 : 1.15}"
    touch-action="pan-y"
    interaction-prompt="none"
    loading="eager"
  >
    <div slot="poster" class="loading-indicator">
      ✨ Loading 3D Realm...
    </div>
  </model-viewer>

  <script>
    var viewer = document.getElementById('viewer');
    viewer.addEventListener('load', function() {
      window.ReactNativeWebView.postMessage('MODEL_READY');
    });
    function changeAnimation(event) {
      try {
        var data = JSON.parse(event.data);
        if (data.type === 'SET_ANIMATION') {
          if (data.bossHeat != null && viewer.model) {
            var colors = [[0.86, 0.02, 0.003], [1, 0.14, 0.004], [1, 0.88, 0.32]];
            viewer.model.materials.forEach(function(material) {
              if (material.name === 'M_Molten_Lava') material.setEmissiveFactor(colors[data.bossHeat]);
            });
          }
          viewer.animationName = data.animationName;
          if (data.autoplay && viewer.play) viewer.play();
        }
      } catch (err) {}
    }
    window.addEventListener('message', changeAnimation);
    document.addEventListener('message', changeAnimation);
  </script>
</body>
</html>
    `;
  }, [model, modelDataUri, autoRotate, interactive, cameraOrbit, autoplay, showcase]);

  return (
    <View style={[styles.container, { height }, style]}>
      {loadError ? (
        <View style={styles.loadingContainer}>
          <Text style={{ color: '#94A3B8', fontSize: 13, fontWeight: '600' }}>
            ⚠️ 3D không khả dụng
          </Text>
        </View>
      ) : !modelDataUri ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="small" color="#06B6D4" />
          <Text style={{ color: '#38BDF8', fontSize: 12, marginTop: 8 }}>
            ✨ Đang tải 3D Realm...
          </Text>
        </View>
      ) : (
        <WebView
          ref={webviewRef}
          originWhitelist={['*']}
          source={{ html }}
          onMessage={(event) => {
            if (event.nativeEvent.data === 'MODEL_READY') sendAnimation();
          }}
          style={styles.webview}
          scrollEnabled={false}
          bounces={false}
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          allowsInlineMediaPlayback={true}
          renderLoading={() => (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="small" color="#06B6D4" />
            </View>
          )}
          startInLoadingState={true}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
    borderWidth: 1,
    borderColor: 'rgba(99, 102, 241, 0.2)',
  },
  webview: {
    backgroundColor: 'transparent',
    flex: 1,
  },
  loadingContainer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
  },
});
