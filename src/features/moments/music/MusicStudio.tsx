import { useState, useEffect } from 'react';
import { Text, View, TextInput, Pressable, Platform, Image } from 'react-native';
import { getDocumentAsync } from 'expo-document-picker';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { supabase } from '@/core/network/supabase';
import { useAuthStore } from '@/core/state/useAuthStore';
import { Pill, s, useInk } from '../MomentUI';
import { themes } from '../moments';
import type { CatalogRow } from './catalog';

type Entry = CatalogRow & {
  active: boolean;
  available_until: string | null;
  rights_reference: string | null;
};
type Media = { name: string; bytes: ArrayBuffer; uri: string; peaks?: number[] };
async function rpc(op: string, input: object = {}) {
  if (!supabase) throw Error();
  const { data, error } = await supabase.rpc('note_music_studio', { p_action: op, p_input: input });
  if (error) throw error;
  return data;
}
async function readFile(cover: boolean): Promise<Media | undefined> {
  const result = await getDocumentAsync({
    type: cover ? ['image/jpeg', 'image/png'] : ['audio/mpeg', 'audio/mp3'],
    copyToCacheDirectory: true,
  });
  if (result.canceled) return;
  const file = result.assets[0]!;
  if ((file.size ?? 0) > (cover ? 8 : 2) * 1024 * 1024) throw Error();
  if (cover) {
    const context = ImageManipulator.manipulate(file.uri);
    try {
      const original = await context.renderAsync();
      const { width, height } = original;
      original.release();
      const size = Math.min(width, height);
      context
        .crop({
          originX: Math.floor((width - size) / 2),
          originY: Math.floor((height - size) / 2),
          width: size,
          height: size,
        })
        .resize({ width: 480 });
      const frame = await context.renderAsync();
      try {
        const { uri } = await frame.saveAsync({ format: SaveFormat.JPEG, compress: 0.82 });
        const bytes =
          Platform.OS === 'web' ? await (await fetch(uri)).arrayBuffer() : await new File(uri).arrayBuffer();
        if (bytes.byteLength > 524288) throw Error();
        return { uri, name: file.name, bytes };
      } finally {
        frame.release();
      }
    } finally {
      context.release();
    }
  }
  const bytes =
    Platform.OS === 'web' ? await file.file!.arrayBuffer() : await new File(file.uri).arrayBuffer();
  const header = new Uint8Array(bytes);
  if (
    bytes.byteLength > 2097152 ||
    bytes.byteLength < 128 ||
    !(
      (header[0] === 255 && (header[1]! & 224) === 224) ||
      (header[0] === 73 && header[1] === 68 && header[2] === 51)
    )
  )
    throw Error();
  let peaks: number[] | undefined;
  if (Platform.OS === 'web' && typeof OfflineAudioContext !== 'undefined') {
    const samples = (
      await new OfflineAudioContext(1, 1, 16000).decodeAudioData(bytes.slice(0))
    ).getChannelData(0);
    peaks = Array.from({ length: 64 }, (_, i) => {
      let value = 0;
      for (let j = Math.floor((samples.length * i) / 64); j < (samples.length * (i + 1)) / 64; j += 8)
        value = Math.max(value, Math.abs(samples[j]!));
      return Math.min(100, Math.round(100 * value));
    });
  }
  return { name: file.name, uri: file.uri, bytes, peaks };
}
const empty = { title: '', artist: '', genre: '', rights: '', until: '' };
export function MusicStudio({ owner }: { owner: string }) {
  const c = useInk();
  const [fields, setFields] = useState(empty);
  const [region, setRegion] = useState('vn');
  const [tone, setTone] = useState(6);
  const [audio, setAudio] = useState<Media>();
  const [cover, setCover] = useState<Media>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [asOf, setAsOf] = useState(Date.now);
  const [rows, setRows] = useState<Entry[]>([]);
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let alive = true;
    void rpc('list', { offset: page * 30 })
      .then((data) => {
        if (alive) {
          setRows(data);
          setAsOf(Date.now());
        }
      })
      .catch(() => {
        if (alive) setMessage('Không tải được danh mục. Kiểm tra quyền quản trị và migration.');
      });
    return () => {
      alive = false;
    };
  }, [page, revision]);
  async function run(work: () => Promise<void>, fallback: string) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await work();
    } catch {
      setMessage(fallback);
    } finally {
      setBusy(false);
    }
  }
  function select(art: boolean) {
    void run(
      async () => {
        const chosen = await readFile(art);
        if (chosen) (art ? setCover : setAudio)(chosen);
      },
      art ? 'Chọn ảnh JPG hoặc PNG tối đa 8 MiB.' : 'Chọn bản thu MP3 hợp lệ tối đa 2 MiB.',
    );
  }
  function publish() {
    void run(async () => {
      if (
        !audio ||
        !fields.title.trim() ||
        !fields.artist.trim() ||
        !fields.genre.trim() ||
        fields.rights.trim().length < 3
      ) {
        setMessage('Điền tên, nghệ sĩ, thể loại, căn cứ sử dụng và chọn MP3.');
        return;
      }
      const date = fields.until.trim();
      const until = date ? new Date(date + 'T23:59:59.000Z') : null;
      if (
        until &&
        (!Number.isFinite(+until) || until.toISOString().slice(0, 10) !== date || +until <= Date.now())
      ) {
        setMessage('Ngày hết hạn cần nằm trong tương lai, theo dạng YYYY-MM-DD.');
        return;
      }
      const check = () => {
        if (useAuthStore.getState().user?.id !== owner || !supabase) throw Error();
        return supabase;
      };
      check();
      const { id } = await rpc('draft', {
        ...fields,
        region,
        tone,
        until: until?.toISOString(),
        cover: !!cover,
        peaks: audio.peaks,
      });
      try {
        if (
          (
            await check()
              .storage.from('note-music')
              .upload(id + '.mp3', audio.bytes, { contentType: 'audio/mpeg' })
          ).error
        )
          throw Error();
        if (
          cover &&
          (
            await check()
              .storage.from('note-covers')
              .upload(id + '.jpg', cover.bytes, { contentType: 'image/jpeg' })
          ).error
        )
          throw Error();
        check();
        await rpc('enable', { id });
        setMessage('Đã phát hành ' + fields.title);
        setAudio(undefined);
        setCover(undefined);
        setFields(empty);
        setPage(0);
      } finally {
        setRevision((x) => x + 1);
      }
    }, 'Chưa thể phát hành. Bản thiếu tệp sẽ không hiển thị cho người dùng.');
  }
  const body = { color: c.ink, flexShrink: 1, fontSize: 15 },
    muted = { color: c.muted, flexShrink: 1, fontSize: 13 };
  function field(key: keyof typeof empty, label: string, limit = 100) {
    return (
      <View style={{ gap: 6 }}>
        <Text style={body}>{label}</Text>
        <TextInput
          accessibilityLabel={label}
          editable={!busy}
          maxLength={limit}
          value={fields[key]}
          onChangeText={(value) => setFields((old) => ({ ...old, [key]: value }))}
          style={[s.field, { backgroundColor: c.tile, color: c.ink }]}
        />
      </View>
    );
  }
  return (
    <View
      style={{
        backgroundColor: c.bg,
        width: '100%',
        maxWidth: 720,
        alignSelf: 'center',
        borderRadius: 22,
        padding: 18,
        gap: 14,
      }}
    >
      <Text style={[s.title, { color: c.ink }]}>Papyrus Music</Text>
      <Text style={muted}>
        Chỉ tải bản thu và ảnh bìa được phép chia sẻ với mọi người dùng Papyrus. Mỗi bản thu mới có một mã
        riêng.
      </Text>
      {field('title', 'Tên bài hát')}
      {field('artist', 'Nghệ sĩ')}
      {field('genre', 'Thể loại', 48)}
      <View style={s.row}>
        <Pill label="Việt Nam" disabled={busy} primary={region === 'vn'} action={() => setRegion('vn')} />
        <Pill
          label="Quốc tế"
          disabled={busy}
          primary={region === 'global'}
          action={() => setRegion('global')}
        />
      </View>
      {field('rights', 'Nguồn hoặc mã giấy phép (chỉ quản trị viên)', 240)}
      {field('until', 'Hết hạn cuối ngày UTC (YYYY-MM-DD, có thể để trống)', 10)}
      <View style={s.row}>
        <Pill disabled={busy} label="Chọn MP3" action={() => select(false)} />
        <Pill disabled={busy} label="Chọn ảnh bìa" action={() => select(true)} />
      </View>
      <Text style={muted}>{audio?.name || 'MP3 tối đa 2 MiB. Ảnh bìa không bắt buộc.'}</Text>
      {cover && (
        <View style={s.row}>
          <Image source={{ uri: cover.uri }} style={{ width: 86, height: 86, borderRadius: 12 }} />
          <Pill label="Gỡ bìa" action={() => setCover(undefined)} disabled={busy} />
        </View>
      )}
      <Text style={body}>Màu Note · {themes[tone]?.[0]}</Text>
      <View style={s.row}>
        {themes.map(([label, color], i) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityLabel={label}
            disabled={busy}
            accessibilityState={{ selected: tone === i }}
            onPress={() => setTone(i)}
            style={{
              width: 44,
              height: 44,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 22,
              backgroundColor: color,
            }}
          >
            <Text style={{ color: 'white', fontSize: 20 }}>{tone === i ? '✓' : ''}</Text>
          </Pressable>
        ))}
      </View>
      <Pill label={busy ? 'Đang xử lý…' : 'Phát hành bài hát'} action={publish} disabled={busy} primary />
      {!!message && (
        <Text accessibilityRole="alert" style={body}>
          {message}
        </Text>
      )}
      <Text style={[s.title, { color: c.ink }]}>Danh mục</Text>
      {rows.map((r) => (
        <View key={r.id} style={[s.row, { justifyContent: 'space-between', paddingVertical: 6 }]}>
          <View style={{ flex: 1, minWidth: 125, gap: 3 }}>
            <Text style={body}>
              {r.title} · {r.artist}
            </Text>
            <Text style={muted}>
              {r.genre} ·{' '}
              {r.active
                ? r.available_until && Date.parse(r.available_until) <= asOf
                  ? 'Hết hạn'
                  : 'Đang phát'
                : 'Đã ẩn'}
              {r.available_until ? ' · ' + r.available_until.slice(0, 10) : ''}
            </Text>
            <Text style={muted}>{r.rights_reference}</Text>
          </View>
          <Pill
            disabled={busy}
            label={r.active ? 'Tạm ẩn' : 'Bật phát'}
            action={() =>
              void run(async () => {
                await rpc(r.active ? 'disable' : 'enable', { id: r.id });
                setRevision((x) => x + 1);
              }, 'Kiểm tra tệp và thời hạn sử dụng.')
            }
          />
        </View>
      ))}
      <View style={s.row}>
        {page > 0 && <Pill label="Trang trước" action={() => setPage((x) => x - 1)} />}
        <Pill label="Làm mới" action={() => setRevision((x) => x + 1)} />
        {rows.length === 30 && <Pill label="Trang sau" action={() => setPage((x) => x + 1)} />}
      </View>
    </View>
  );
}
