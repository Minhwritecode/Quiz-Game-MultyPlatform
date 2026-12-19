import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { usePapyrusStore } from '@/core/state/usePapyrusStore';
import { AppIcon } from '@/shared/AppIcon';
import { Gif, NoteMedia } from './NoteMedia';
import { InstantCamera } from './InstantCamera';
import {
  canOpen,
  characters,
  colors,
  reactions,
  timeLeft,
  type Audience,
  type Moment,
  type Person,
  type LocalTrack,
  type Track,
} from './moments';
import {
  FloatingStack,
  Bubble,
  Face,
  Glass,
  Music,
  Pill,
  Sheet,
  s,
  tracks,
  songName,
  useInk,
} from './MomentUI';
import { useMoments } from './useMoments';

type Panel = 'note' | 'camera' | 'photo' | 'archive' | 'circle' | 'viewer' | 'list' | 'remove' | null;
type Props = {
  me: string;
  name: string;
  avatar: string | null;
  toast: (msg: string) => void;
  chat: (id: string) => void;
};
const dataURI = (bytes: string) => 'data:image/jpeg;base64,' + bytes;
const audienceName = (value: Audience) => (value === 'close' ? 'Bạn thân' : 'Bạn bè');

export function MomentRail({ me, name, avatar, toast, chat }: Props) {
  const { feed, now, request, refresh, online } = useMoments(me);
  const c = useInk();
  const { height } = useWindowDimensions();
  const haptics = usePapyrusStore((state) => state.haptics);
  const [panel, setPanel] = useState<Panel>(null);
  const [previous, setPrevious] = useState<Panel>(null);
  const [body, setBody] = useState('');
  const [theme, setTheme] = useState(0);
  const [once, setOnce] = useState(false);
  const [audience, setAudience] = useState<Audience>('friends');
  const [gif, setGif] = useState<string | null>(null);
  const [song, setSong] = useState<string | null>(null);
  const [track, setTrack] = useState<Track | null>(null);
  const [photo, setPhoto] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [friends, setFriends] = useState<Person[]>([]);
  const [archive, setArchive] = useState<Moment[]>([]);
  const [more, setMore] = useState(false);
  const [selected, setSelected] = useState('');
  const [archived, setArchived] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const generation = useRef(0);
  const notes = feed.filter((m) => m.kind === 'note');
  const mine = notes.find((m) => m.owner === me);
  const instants = feed.filter((m) => m.kind === 'instant');
  const item = (archived ? archive : feed).find((m) => m.id === selected);
  const rail = archived ? archive : item?.kind === 'note' ? notes : instants;
  const viewing = panel === 'viewer' || panel === 'remove';
  const writing = panel === 'note' || panel === 'photo';
  const cap = panel === 'note' ? 60 : 160;
  const pulse = () => {
    if (haptics && Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => undefined);
  };
  const close = useCallback(() => {
    generation.current++;
    lock.current = false;
    setPanel(null);
    setBusy(false);
    setSelected('');
    setPhoto('');
    setPreview(null);
    setBody('');
    setPrevious(null);
    setTrack(null);
    setGif(null);
    setSong(null);
    setTheme(0);
    setOnce(false);
    setAudience('friends');
    setError('');
    setArchived(false);
    setFriends([]);
    setArchive([]);
  }, []);
  useFocusEffect(useCallback(() => () => close(), [close]));
  useEffect(() => {
    if ((viewing && (!item || online === false)) || (panel === 'archive' && online === false)) {
      const timer = setTimeout(close, 0);
      return () => clearTimeout(timer);
    }
  }, [viewing, item, online, close, panel]);
  useEffect(() => {
    if (!viewing && panel !== 'list') return;
    const listener = AppState.addEventListener('change', (state) => {
      if (state !== 'active') close();
    });
    const visibility = () => {
      if (document.hidden) close();
    };
    if (Platform.OS === 'web') document.addEventListener('visibilitychange', visibility);
    return () => {
      listener.remove();
      if (Platform.OS === 'web') document.removeEventListener('visibilitychange', visibility);
    };
  }, [close, panel, viewing]);

  async function run(work: (valid: () => boolean) => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    pulse();
    const token = generation.current;
    const valid = () => token === generation.current;
    try {
      await work(valid);
    } catch (e) {
      if (!valid()) return;
      const message =
        e instanceof Error && e.message.includes('Empty circle')
          ? 'Hãy thêm người vào Bạn thân trước khi chia sẻ.'
          : e instanceof Error && e.message.includes('Already opened')
            ? 'Instant này đã được mở.'
            : 'Chưa thực hiện được. Kiểm tra kết nối và quyền xem rồi thử lại.';
      if (panel) setError(message);
      else toast(message);
      void refresh();
    } finally {
      if (valid()) {
        lock.current = false;
        setBusy(false);
      }
    }
  }

  function open(m: Moment, fromArchive = false) {
    if (!canOpen(m, me, now)) return;
    void run(async (valid) => {
      const bytes =
        m.kind === 'instant' ? (await request<{ photo: string }>('open', { id: m.id })).photo : '';
      if (!valid()) return;
      setSelected(m.id);
      setArchived(fromArchive);
      setPhoto(bytes);
      setBody('');
      setPanel('viewer');
      if (m.once) void refresh();
    });
  }
  function browse(next: boolean) {
    const index = rail.findIndex((m) => m.id === selected);
    const m = rail[index + (next ? 1 : -1)];
    if (!m) return;
    if (m.once && m.owner !== me) {
      setPanel('list');
      setPhoto('');
      setBody('');
      return;
    }
    open(m, archived);
  }
  function listArchive(append = false) {
    void run(async (valid) => {
      const rows = await request<Moment[]>('archive', {
        before: append ? archive.at(-1)?.created : undefined,
      });
      if (!valid()) return;
      setMore(rows.length === 30);
      setArchive(append ? [...archive, ...rows] : rows);
      setPanel('archive');
    });
  }
  function circle() {
    void run(async (valid) => {
      const rows = await request<Person[]>('friends');
      if (!valid()) return;
      setFriends(rows);
      setPrevious(panel);
      setPanel('circle');
    });
  }
  function toggle(friend: Person) {
    void run(async (valid) => {
      await request('circle', { peer: friend.id, close: !friend.close });
      if (valid())
        setFriends((old) => old.map((row) => (row.id === friend.id ? { ...row, close: !row.close } : row)));
    });
  }
  function edit(note?: Moment) {
    pulse();
    setPanel('note');
    setBody(note?.body || '');
    setTheme(note?.theme ?? 0);
    setTrack(note?.track ?? null);
    setGif(note?.gif ?? null);
    setSong(note?.song ?? null);
    setAudience(note?.audience ?? 'friends');
    setSelected(note?.id ?? '');
  }
  function share() {
    void run(async (valid) => {
      const input =
        panel === 'note'
          ? { kind: 'note', track, gif, theme, id: selected || undefined }
          : { kind: 'instant', once, photo, preview };
      await request(selected ? 'edit' : 'publish', { ...input, body: body.trim(), audience });
      if (!valid()) return;
      close();
      toast(selected ? 'Đã cập nhật Note' : 'Đã chia sẻ trong 24 giờ');
      void refresh();
    });
  }
  function react(emoji: string) {
    void run(async (valid) => {
      await request('react', { id: selected, reaction: item?.reaction === emoji ? null : emoji });
      if (valid()) await refresh();
    });
  }
  function reply() {
    void run(async (valid) => {
      const result = await request<{ room: string }>('reply', { id: selected, body: body.trim() });
      if (valid()) {
        close();
        chat(result.room);
      }
    });
  }
  function back() {
    setError('');
    if (panel === 'circle' && previous) {
      setPanel(previous);
      return;
    }
    if (panel === 'remove') {
      setPanel('viewer');
      return;
    }
    if (panel === 'viewer' && item?.kind === 'instant') {
      setPhoto('');
      setBody('');
      setSelected('');
      setPanel(archived ? 'archive' : 'list');
      return;
    }
    close();
  }

  const title =
    panel === 'note'
      ? selected
        ? 'Chỉnh sửa Note'
        : 'Note mới'
      : panel === 'photo'
        ? 'Chia sẻ Instant'
        : panel === 'circle'
          ? 'Bạn thân'
          : panel === 'archive'
            ? 'Kho riêng tư'
            : panel === 'list'
              ? 'Instants'
              : panel === 'remove'
                ? 'Xác nhận xóa'
                : (item?.name ?? '');
  const field = [s.field, { backgroundColor: c.tile, color: c.ink }];
  const neutral = [s.small, { color: c.muted }];
  const stack = instants.filter((m) => canOpen(m, me, now)).slice(0, 3);
  return (
    <>
      <View style={{ gap: 2 }}>
        <View style={[s.row, { justifyContent: 'space-between', paddingHorizontal: 5 }]}>
          <Text style={{ fontSize: 14, color: c.ink, fontWeight: '800', flexShrink: 1 }}>
            Notes & Instants
          </Text>
          <View style={s.row}>
            {(busy || online === null) && <ActivityIndicator size="small" color={c.accent} />}
            {online === false ? (
              <Pill label="Thử kết nối lại" icon="refresh" action={() => void refresh()} />
            ) : (
              <>
                <Pill small label="Bạn thân" icon="people" action={circle} disabled={busy} />
                <Pill
                  small
                  label="Kho Instant riêng"
                  icon="archive"
                  action={() => listArchive()}
                  disabled={busy}
                />
              </>
            )}
          </View>
        </View>
        {online === false ? (
          <Text style={neutral}>Chưa kết nối được Notes và Instants.</Text>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flexGrow: 0 }}
            contentContainerStyle={{ alignItems: 'flex-end', gap: 6, paddingVertical: 5 }}
          >
            <View style={{ width: 84, alignItems: 'center', gap: 5 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={instants.length ? 'Xem Instants' : 'Tạo Instant'}
                style={{ width: 79, height: 76, alignItems: 'center', justifyContent: 'center' }}
                disabled={busy || !online}
                onPress={() => {
                  pulse();
                  setPanel(instants.length ? 'list' : 'camera');
                }}
              >
                <FloatingStack key={stack[0]?.id ?? 'empty'}>
                  {[2, 1, 0].map((i) => (
                    <View
                      key={i}
                      style={[
                        styles.polaroid,
                        {
                          backgroundColor: ['#7458DE', '#F7B173', '#75C7BF'][i],
                          transform: [
                            { translateX: i === 1 ? -10 : i === 2 ? 10 : 0 },
                            { rotate: i === 1 ? '-13deg' : i === 2 ? '13deg' : '2deg' },
                          ],
                        },
                      ]}
                    >
                      {stack[i]?.preview ? (
                        <Image
                          source={{ uri: dataURI(stack[i]!.preview!) }}
                          style={{ width: 47, height: 54, borderRadius: 10 }}
                        />
                      ) : stack[i] ? (
                        <Face name={stack[i]!.name} avatar={stack[i]!.avatar} size={36} />
                      ) : i === 0 ? (
                        <AppIcon name="camera" color="white" size={25} />
                      ) : null}
                    </View>
                  ))}
                </FloatingStack>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Chụp Instant"
                disabled={busy || !online}
                style={styles.add}
                onPress={() => {
                  pulse();
                  setPanel('camera');
                }}
              >
                <AppIcon name="add" color="white" size={18} />
              </Pressable>
              <Text style={[s.small, { color: c.ink }]}>
                Instant{stack.length ? ' · ' + instants.length : ''}
              </Text>
            </View>
            {[mine, ...notes.filter((m) => m.owner !== me)].map((m) => (
              <Pressable
                key={m?.id ?? 'new'}
                accessibilityRole="button"
                disabled={busy || !online}
                accessibilityLabel={m ? 'Xem Note của ' + m.name : 'Viết Note'}
                onPress={() => (m ? open(m) : edit())}
                style={{ width: 98, alignItems: 'center', gap: 4 }}
              >
                <Bubble mini theme={m?.theme ?? 5}>
                  {m?.gif && <Gif key={m.gif} id={m.gif} size={32} />}
                  <Text numberOfLines={2} style={[s.small, { color: 'white' }]}>
                    {m
                      ? (m.track ? '♫ ' : '') + (m.body || (m.track ? songName(m.track, m.song) : 'GIF'))
                      : 'Viết Note…'}
                  </Text>
                </Bubble>
                <Face name={m?.name ?? name} avatar={m?.avatar ?? (m ? null : avatar)} />
                <Text numberOfLines={1} style={[s.small, { color: c.ink }]}>
                  {!m || m.owner === me ? 'Bạn' : m.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </View>

      {panel === 'camera' ? (
        <Modal visible animationType="fade" onRequestClose={close}>
          <InstantCamera
            close={close}
            onPhoto={({ bytes, preview }) => {
              pulse();
              setPreview(preview);
              setPhoto(bytes);
              setPanel('photo');
            }}
          />
        </Modal>
      ) : (
        panel && (
          <Sheet
            key={panel}
            title={title}
            action={
              writing ? (
                <Pill
                  label={selected ? 'Lưu' : 'Chia sẻ'}
                  primary
                  icon="paper-plane"
                  action={share}
                  disabled={busy || (panel === 'note' ? !body.trim() && !track && !gif : !photo)}
                />
              ) : undefined
            }
            full={writing || (panel === 'viewer' && item?.kind === 'instant')}
            busy={busy}
            error={error}
            close={back}
            swipe={panel === 'viewer' ? browse : undefined}
          >
            {busy && <ActivityIndicator color={c.accent} />}
            {writing && (
              <>
                {panel === 'note' ? (
                  <>
                    <Bubble theme={theme}>
                      {gif && <Gif id={gif} key={gif} />}
                      <TextInput
                        value={body}
                        onChangeText={(v) => setBody(characters(v, 60))}
                        placeholder="Bạn đang nghĩ gì?"
                        placeholderTextColor="#FFFFFFCC"
                        multiline
                        autoFocus
                        accessibilityLabel="Nội dung Note"
                        style={[s.thought, { minHeight: 42, maxWidth: 310 }]}
                      />
                      {track && (
                        <Text style={[s.small, { color: 'white', marginTop: 5 }]}>
                          ♫ {songName(track, song)}
                        </Text>
                      )}
                    </Bubble>
                    <View
                      style={{ borderColor: colors[theme], borderWidth: 3, padding: 4, borderRadius: 65 }}
                    >
                      <Face name={name} avatar={avatar} size={94} />
                    </View>
                  </>
                ) : (
                  <>
                    <Image
                      source={{ uri: dataURI(photo) }}
                      resizeMode="contain"
                      style={[styles.photo, { height: height * 0.38 }]}
                    />
                    <View style={s.row}>
                      <Pill
                        icon="camera"
                        label="Chụp lại"
                        disabled={busy}
                        action={() => {
                          setPhoto('');
                          setPanel('camera');
                        }}
                      />
                      <Pill
                        icon={once ? 'checkmark-circle' : 'refresh'}
                        primary={once}
                        label={once ? 'Xem một lần' : 'Xem lại trong 24h'}
                        action={() => setOnce(!once)}
                      />
                    </View>
                    <TextInput
                      value={body}
                      onChangeText={(v) => setBody(characters(v, 160))}
                      style={[field, { width: '100%' }]}
                      multiline
                      placeholder="Thêm chú thích…"
                      accessibilityLabel="Chú thích"
                      placeholderTextColor={c.muted}
                    />
                  </>
                )}
                <Text style={neutral}>
                  {Array.from(body).length} / {cap} ·{' '}
                  {selected && item ? timeLeft(item.expires, now) : 'Hiển thị trong 24 giờ'}
                </Text>
                {panel === 'note' && (
                  <>
                    <Glass>
                      {colors.map((color, i) => (
                        <Pressable
                          key={color}
                          accessibilityRole="button"
                          accessibilityLabel={'Màu ' + (i + 1)}
                          accessibilityState={{ selected: i === theme }}
                          onPress={() => {
                            pulse();
                            setTheme(i);
                          }}
                          style={{
                            backgroundColor: color,
                            width: 34,
                            height: 34,
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderRadius: 24,
                          }}
                        >
                          {theme === i && <AppIcon name="checkmark" size={19} color="white" />}
                        </Pressable>
                      ))}
                    </Glass>
                    <View style={s.row}>
                      {(Object.keys(tracks) as LocalTrack[]).map((t) => (
                        <Pill
                          key={t}
                          label={'♫ ' + tracks[t].name}
                          primary={track === t}
                          action={() => setTrack(track === t ? null : t)}
                        />
                      ))}
                    </View>
                    <NoteMedia
                      gif={gif}
                      onGif={setGif}
                      onSong={(id, label) => {
                        setTrack(id);
                        setSong(label);
                      }}
                    />
                    {track && (
                      <View style={s.row}>
                        <Music key={track} track={track} song={song} />
                        <Pill
                          label="Gỡ nhạc"
                          small
                          icon="close"
                          action={() => {
                            setTrack(null);
                            setSong(null);
                          }}
                        />
                      </View>
                    )}
                    {gif?.startsWith('giphy:') && <Text style={neutral}>Powered by GIPHY</Text>}
                    <View style={s.row}>
                      {reactions.map((r) => (
                        <Pressable
                          key={r}
                          accessibilityRole="button"
                          accessibilityLabel={r}
                          style={styles.emoji}
                          onPress={() => setBody(characters(body + r, 60))}
                        >
                          <Text style={{ fontSize: 21 }}>{r}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </>
                )}
                <View style={s.row}>
                  {(['friends', 'close'] as const).map((value) => (
                    <Pill
                      key={value}
                      label={audienceName(value)}
                      icon={audience === value ? 'checkmark' : 'people'}
                      primary={audience === value}
                      action={() => setAudience(value)}
                    />
                  ))}
                  <Pill label="Chọn bạn thân" icon="person-add" small action={circle} disabled={busy} />
                </View>
                {audience === 'close' && (
                  <Text style={neutral}>
                    Chỉ những người trong danh sách Bạn thân khi chia sẻ mới xem được.
                  </Text>
                )}
              </>
            )}

            {panel === 'circle' && (
              <>
                <Text style={neutral}>
                  Chọn bạn thân cho Notes và Instants. Bỏ chọn sẽ thu hồi quyền xem các bài dành riêng cho bạn
                  thân.
                </Text>
                {!friends.length && <Text style={neutral}>Bạn chưa có bạn bè đã xác nhận.</Text>}
                {friends.map((friend) => (
                  <Pressable
                    key={friend.id}
                    onPress={() => toggle(friend)}
                    disabled={busy}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: friend.close }}
                    style={styles.entry}
                  >
                    <Face name={friend.name} avatar={friend.avatar} size={42} />
                    <Text style={{ color: c.ink, flex: 1, fontWeight: '700' }}>{friend.name}</Text>
                    <AppIcon
                      name={friend.close ? 'checkmark-circle' : 'add-circle'}
                      color={friend.close ? c.accent : c.muted}
                      size={24}
                    />
                  </Pressable>
                ))}
                <Pill label="Xong" primary action={back} disabled={busy} />
              </>
            )}

            {(panel === 'archive' || panel === 'list') && (
              <>
                {panel === 'archive' ? (
                  <Text style={neutral}>Chỉ bạn có thể xem lại ảnh của mình sau 24 giờ.</Text>
                ) : (
                  <Pill label="Chụp Instant" icon="camera" primary action={() => setPanel('camera')} />
                )}
                {!(panel === 'archive' ? archive : instants).length && (
                  <Text style={neutral}>Chưa có Instant nào.</Text>
                )}
                {(panel === 'archive' ? archive : instants).map((m) => {
                  const allowed = canOpen(m, me, now);
                  return (
                    <Pressable
                      accessibilityRole="button"
                      key={m.id}
                      style={[styles.entry, { backgroundColor: c.tile, opacity: allowed ? 1 : 0.65 }]}
                      disabled={!allowed || busy}
                      onPress={() => open(m, panel === 'archive')}
                    >
                      {m.preview ? (
                        <Image
                          source={{ uri: dataURI(m.preview) }}
                          style={{ width: 46, height: 55, borderRadius: 11 }}
                        />
                      ) : (
                        <Face name={m.name} avatar={m.avatar} size={46} />
                      )}
                      <View style={{ gap: 4, flex: 1 }}>
                        <Text numberOfLines={1} style={{ color: c.ink, fontWeight: '800' }}>
                          {m.owner === me ? 'Bạn' : m.name}
                        </Text>
                        <Text style={{ fontSize: 12, color: c.muted }}>
                          {panel === 'archive'
                            ? new Date(m.created).toLocaleString('vi-VN')
                            : timeLeft(m.expires, now)}
                        </Text>
                      </View>
                      <Text style={[s.small, { color: c.accent }]}>
                        {allowed ? (m.once && m.owner !== me ? 'Mở một lần' : 'Xem') : 'Đã mở'}
                      </Text>
                    </Pressable>
                  );
                })}
                {panel === 'archive' && more && (
                  <Pill action={() => listArchive(true)} disabled={busy} label="Ảnh cũ hơn" />
                )}
              </>
            )}

            {panel === 'viewer' && item && (
              <>
                <Text style={neutral}>
                  {audienceName(item.audience)} · {timeLeft(item.expires, now)}
                  {item.once ? '  ·  Xem một lần' : ''}
                </Text>
                {item.kind === 'note' ? (
                  <>
                    <Bubble theme={item.theme}>
                      {item.gif && <Gif id={item.gif} key={item.gif} />}
                      {!!item.body && <Text style={s.thought}>{item.body}</Text>}
                      {item.track && (
                        <Text style={[s.small, { color: 'white' }]}>♫ {songName(item.track, item.song)}</Text>
                      )}
                    </Bubble>
                    {item.gif?.startsWith('giphy:') && <Text style={neutral}>Powered by GIPHY</Text>}
                    <Face name={item.name} avatar={item.avatar} size={76} />
                    {item.track && <Music key={item.track} track={item.track} song={item.song} />}
                  </>
                ) : (
                  <>
                    <Image
                      source={{ uri: dataURI(photo) }}
                      style={[styles.photo, { height: height * 0.46 }]}
                      resizeMode="contain"
                    />
                    {!!item.body && <Text style={[s.title, { color: c.ink }]}>{item.body}</Text>}
                  </>
                )}
                {item.owner === me ? (
                  <>
                    {item.reactions?.map((r, i) => (
                      <Text style={{ color: c.ink }} key={i}>
                        {r.emoji} {r.name}
                      </Text>
                    ))}
                    <View style={s.row}>
                      {item.kind === 'note' && <Pill label="Chỉnh sửa" action={() => edit(item)} />}
                      <Pill label="Xóa" danger icon="trash" action={() => setPanel('remove')} />
                    </View>
                  </>
                ) : (
                  <>
                    <Glass>
                      {reactions.map((r) => (
                        <Pressable
                          key={r}
                          accessibilityRole="button"
                          accessibilityLabel={r === '❤️' ? 'Thích' : r}
                          disabled={busy}
                          accessibilityState={{ selected: r === item.reaction }}
                          onPress={() => react(r)}
                          style={[
                            styles.emoji,
                            { backgroundColor: r === item.reaction ? '#9072F078' : undefined },
                          ]}
                        >
                          <Text style={{ fontSize: 23 }}>{r}</Text>
                        </Pressable>
                      ))}
                    </Glass>
                    <View style={[s.row, { width: '100%' }]}>
                      <TextInput
                        value={body}
                        onChangeText={(v) => setBody(characters(v, 900))}
                        placeholder="Trả lời riêng…"
                        accessibilityLabel="Trả lời riêng"
                        onSubmitEditing={() => {
                          if (body.trim()) reply();
                        }}
                        placeholderTextColor={c.muted}
                        style={[field, { flex: 1 }]}
                      />
                      <Pill
                        small
                        primary
                        icon="send"
                        label="Gửi tin nhắn"
                        disabled={!body.trim() || busy}
                        action={reply}
                      />
                    </View>
                    <Text style={neutral}>Cảm xúc và trả lời sẽ xuất hiện trong đoạn chat riêng.</Text>
                  </>
                )}
              </>
            )}
            {panel === 'remove' && item && (
              <>
                <Text style={[s.title, { color: c.ink }]}>
                  {item.kind === 'note' ? 'Xóa Note này?' : 'Xóa Instant khỏi cả kho riêng tư?'}
                </Text>
                <View style={s.row}>
                  <Pill label="Hủy" action={back} disabled={busy} />
                  <Pill
                    label="Xóa vĩnh viễn"
                    danger
                    disabled={busy}
                    action={() =>
                      void run(async (valid) => {
                        await request('delete', { id: selected });
                        if (valid()) {
                          close();
                          void refresh();
                        }
                      })
                    }
                  />
                </View>
              </>
            )}
          </Sheet>
        )
      )}
    </>
  );
}

const styles = StyleSheet.create({
  polaroid: {
    position: 'absolute',
    width: 51,
    height: 62,
    borderRadius: 13,
    borderWidth: 2,
    borderBottomWidth: 6,
    borderColor: '#FFFFFFED',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2A2056',
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 6,
    shadowOpacity: 0.19,
    elevation: 3,
  },
  add: {
    position: 'absolute',
    bottom: 17,
    right: 0,
    width: 31,
    height: 31,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#5B40D3',
    borderRadius: 18,
    borderWidth: 2,
    borderColor: 'white',
    elevation: 5,
  },
  emoji: { width: 36, minHeight: 42, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  entry: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 18,
    padding: 12,
  },
  photo: { width: '100%', borderRadius: 22, backgroundColor: '#090910' },
});
