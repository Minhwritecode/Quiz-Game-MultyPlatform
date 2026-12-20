import Timer from 'lucide-react-native/icons/timer';
import Grid3x3 from 'lucide-react-native/icons/grid-3x3';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as Picker from 'expo-image-picker';
import { File } from 'expo-file-system';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '@/shared/AppIcon';

function release(uri: string) {
  if (Platform.OS === 'web') {
    if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
  } else if (uri.startsWith('file:')) {
    try {
      new File(uri).delete();
    } catch {
      /* OS-managed temporary cache */
    }
  }
}

// Always re-encode the pixels before sharing. Never upload the source file or EXIF.
async function jpeg({ uri, width, height }: { uri: string; width: number; height: number }) {
  const context = ImageManipulator.manipulate(uri);
  try {
    if (Math.max(width, height) > 1440) context.resize(width > height ? { width: 1440 } : { height: 1440 });
    const frame = await context.renderAsync();
    try {
      const result = await frame.saveAsync({ format: SaveFormat.JPEG, compress: 0.78, base64: true });
      release(result.uri);
      if (!result.base64 || result.base64.length > 2796204) throw Error('image size');
      context.resize(width > height ? { width: 100 } : { height: 100 });
      const thumbnail = await context.renderAsync();
      try {
        const small = await thumbnail.saveAsync({ format: SaveFormat.JPEG, compress: 0.6, base64: true });
        release(small.uri);
        return {
          bytes: result.base64,
          preview: small.base64 && small.base64.length <= 16384 ? small.base64 : null,
        };
      } finally {
        thumbnail.release();
      }
    } finally {
      frame.release();
    }
  } finally {
    context.release();
  }
}

export function InstantCamera({
  onPhoto,
  close,
}: {
  onPhoto: (image: { bytes: string; preview: string | null }) => void;
  close: () => void;
}) {
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const camera = useRef<CameraView>(null);
  const [permission, request] = useCameraPermissions();
  const [guide, setGuide] = useState(false);
  const [timer, setTimer] = useState(false);
  const [count, setCount] = useState(0);
  const ticker = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(
    () => () => {
      if (ticker.current) clearInterval(ticker.current);
    },
    [],
  );
  function shutter() {
    if (ticker.current) {
      clearInterval(ticker.current);
      ticker.current = null;
      setCount(0);
      return;
    }
    if (!timer) {
      void choose(false);
      return;
    }
    let left = 3;
    setCount(left);
    ticker.current = setInterval(() => {
      left -= 1;
      setCount(left);
      if (!left) {
        if (ticker.current) clearInterval(ticker.current);
        ticker.current = null;
        if (active.current) void choose(false);
      }
    }, 1000);
  }
  const [front, setFront] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [failed, setFailed] = useState(false);
  const safe = useSafeAreaInsets();
  async function choose(library: boolean) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (library) {
        const result = await Picker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
        if (!result.canceled && result.assets[0]) {
          const image = await jpeg(result.assets[0]);
          if (active.current) onPhoto(image);
        }
      } else {
        const shot = await camera.current?.takePictureAsync({ quality: 0.95 });
        if (!shot) throw Error();
        try {
          const image = await jpeg(shot);
          if (active.current) onPhoto(image);
        } finally {
          release(shot.uri);
        }
      }
    } catch {
      setError('Không đọc được ảnh. Thử chụp lại hoặc chọn ảnh khác.');
    } finally {
      setBusy(false);
    }
  }
  const enabled = permission?.granted && !failed;
  return (
    <View style={{ flex: 1, backgroundColor: '#090911' }}>
      {enabled ? (
        <CameraView
          ref={camera}
          facing={front ? 'front' : 'back'}
          style={StyleSheet.absoluteFill}
          onCameraReady={() => setReady(true)}
          onMountError={() => setFailed(true)}
        />
      ) : (
        <View
          style={[
            StyleSheet.absoluteFill,
            { alignItems: 'center', justifyContent: 'center', padding: 25, gap: 12 },
          ]}
        >
          <AppIcon name="camera" size={42} color="white" />
          <Text style={styles.text}>
            {failed
              ? 'Camera chưa khả dụng. Bạn vẫn có thể chọn ảnh từ thư viện.'
              : 'Bật camera để chụp Instant'}
          </Text>
          <Pressable
            accessibilityRole="button"
            style={styles.pill}
            onPress={async () => {
              try {
                if (failed) {
                  setFailed(false);
                  return;
                }
                if (!permission?.canAskAgain && Platform.OS !== 'web') await Linking.openSettings();
                else if (!(await request()).granted)
                  setError('Hãy cho phép camera trong cài đặt thiết bị hoặc trình duyệt.');
              } catch {
                setFailed(true);
              }
            }}
          >
            <Text style={styles.text}>{failed ? 'Thử lại' : 'Cho phép truy cập'}</Text>
          </Pressable>
        </View>
      )}
      {enabled && guide && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {(['33.33%', '66.67%'] as const).map((pos) => (
            <View key={pos} style={StyleSheet.absoluteFill}>
              <View
                style={{
                  position: 'absolute',
                  width: 1,
                  backgroundColor: '#FFFFFF60',
                  left: pos,
                  top: 0,
                  bottom: 0,
                }}
              />
              <View
                style={{
                  position: 'absolute',
                  height: 1,
                  backgroundColor: '#FFFFFF60',
                  top: pos,
                  left: 0,
                  right: 0,
                }}
              />
            </View>
          ))}
        </View>
      )}
      {!!count && (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}
        >
          <Text
            accessibilityLiveRegion="assertive"
            style={{
              fontSize: 98,
              color: 'white',
              fontWeight: '700',
              textShadowColor: '#0006',
              textShadowRadius: 12,
            }}
          >
            {count}
          </Text>
        </View>
      )}
      <View
        style={{
          position: 'absolute',
          top: safe.top + 10,
          left: 14,
          right: 14,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <Pressable
          style={styles.pill}
          accessibilityLabel="Đóng camera"
          accessibilityRole="button"
          onPress={close}
        >
          <AppIcon name="close" color="white" size={24} />
        </Pressable>
        <Text style={[styles.text, { fontSize: 18, textShadowColor: '#0009', textShadowRadius: 6 }]}>
          Instant
        </Text>
        <Pressable
          accessibilityLabel="Hẹn giờ 3 giây"
          accessibilityRole="switch"
          accessibilityState={{ checked: timer }}
          style={styles.pill}
          disabled={busy || !!count}
          onPress={() => setTimer(!timer)}
        >
          <Timer size={23} color={timer ? '#FFE270' : '#fff'} />
        </Pressable>
      </View>
      <View style={{ position: 'absolute', top: safe.top + 74, right: 14 }}>
        <Pressable
          accessibilityLabel="Lưới căn ảnh"
          accessibilityRole="switch"
          accessibilityState={{ checked: guide }}
          style={styles.pill}
          onPress={() => setGuide(!guide)}
        >
          <Grid3x3 size={23} color={guide ? '#FFE270' : '#fff'} />
        </Pressable>
      </View>
      <View
        style={{
          position: 'absolute',
          bottom: safe.bottom + 20,
          left: 0,
          right: 0,
          gap: 12,
          paddingHorizontal: 16,
        }}
      >
        {!!error && <Text style={[styles.text, styles.pill]}>{error}</Text>}
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'space-evenly',
            alignItems: 'center',
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Chọn ảnh"
            disabled={busy || !!count}
            style={styles.pill}
            onPress={() => void choose(true)}
          >
            <AppIcon name="images" color="white" size={26} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={count ? 'Hủy hẹn giờ' : 'Chụp ảnh'}
            disabled={!ready || busy || !enabled}
            style={[
              styles.shutter,
              { opacity: ready && enabled ? 1 : 0.5, borderColor: timer ? '#FFE270' : 'white' },
            ]}
            onPress={shutter}
          >
            {busy ? (
              <ActivityIndicator />
            ) : (
              <View style={{ backgroundColor: 'white', borderRadius: 40, width: 58, height: 58 }} />
            )}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Đảo camera"
            disabled={!enabled || busy || !!count}
            style={[styles.pill, { opacity: enabled ? 1 : 0.4 }]}
            onPress={() => setFront((v) => !v)}
          >
            <AppIcon name="camera-reverse" size={26} color="white" />
          </Pressable>
        </View>
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  text: { color: 'white', textAlign: 'center', fontWeight: '700', flexShrink: 1 },
  pill: { backgroundColor: '#12121888', padding: 13, borderRadius: 32 },
  shutter: {
    width: 76,
    height: 76,
    borderWidth: 4,
    borderColor: 'white',
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
