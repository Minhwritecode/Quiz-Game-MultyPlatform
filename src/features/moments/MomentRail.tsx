import { InstantGallery } from './InstantGallery';
import { InstantFrame, Wash } from './MomentArt';
import { AudiencePicker, EmojiGrid, ThemeGrid, Tools, ToolSheet, type Tool } from './ComposerTools';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Image,
  Keyboard,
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
import { MusicPicker } from './music/MusicPicker';
import type { Clip } from './music/catalog';
import { Gif, GifPicker } from './NoteMedia';
import { InstantCamera } from './InstantCamera';
import {
  appendEmoji,
  canOpen,
  characters,
  reactions,
  timeLeft,
  type Audience,
  type Moment,
  type Person,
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
  Portrait,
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
  const { height, width } = useWindowDimensions();
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [tool, setTool] = useState<Tool | null>(null);
  const reduced = usePapyrusStore((state) => state.reduceMotion);
  const haptics = usePapyrusStore((state) => state.haptics);
  const [panel, setPanel] = useState<Panel>(null);
  const [previous, setPrevious] = useState<Panel>(null);
  const [noteFocused, setNoteFocused] = useState(false);
  const [body, setBody] = useState('');
  const [theme, setTheme] = useState(0);
  const [once, setOnce] = useState(false);
  const [audience, setAudience] = useState<Audience>('friends');
  const [gif, setGif] = useState<string | null>(null);
  const [clip, setClip] = useState<Clip>();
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
    setTool(null);
    setBusy(false);
    setSelected('');
    setPhoto('');
    setPreview(null);
    setBody('');
    setPrevious(null);
    setTrack(null);
    setGif(null);
    setClip(undefined);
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
    setTheme(note?.theme ?? 5);
    setTrack(note?.track ?? null);
    setGif(note?.gif ?? null);
    setSong(note?.song ?? null);
    setClip(note?.seconds ? { start: note.start ?? 0, seconds: note.seconds } : undefined);
    setAudience(note?.audience ?? 'friends');
    setSelected(note?.id ?? '');
  }
  function share() {
    void run(async (valid) => {
      const input =
        panel === 'note'
          ? { kind: 'note', track, song, ...clip, gif, theme, id: selected || undefined }
          : { kind: 'instant', once, photo, preview, theme };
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
  const cannotShare = busy || (panel === 'note' ? !body.trim() && !track && !gif : !photo);
  function openTool(t: Tool) {
    Keyboard.dismiss();
    setError('');
    pulse();
    setTool(t);
  }
  function dismissTool() {
    Keyboard.dismiss();
    pulse();
    setTool(null);
    setError('');
  }
  function back() {
    if (tool) {
      dismissTool();
      return;
    }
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
                          backgroundColor: ['#8761E0', '#FF8A61', '#E83097'][i],
                          transform: [
                            { translateX: i === 1 ? -10 : i === 2 ? 10 : 0 },
                            { rotate: i === 1 ? '-13deg' : i === 2 ? '13deg' : '2deg' },
                          ],
                        },
                      ]}
                    >
                      {!stack[i] && (
                        <View style={[StyleSheet.absoluteFill, { borderRadius: 11, overflow: 'hidden' }]}>
                          <Wash
                            from={['#7173FF', '#FC5C74', '#C540FD'][i]!}
                            to={['#AD2BC8', '#FFB044', '#4267FF'][i]!}
                          />
                        </View>
                      )}
                      {stack[i]?.preview ? (
                        <Image
                          source={{ uri: dataURI(stack[i]!.preview!) }}
                          style={{ width: 47, height: 54, borderRadius: 10 }}
                        />
                      ) : stack[i] ? (
                        <Face name={stack[i]!.name} avatar={stack[i]!.avatar} size={36} />
                      ) : i === 0 ? (
                        <View style={{ zIndex: 1 }}>
                          <AppIcon name="camera" color="white" size={26} />
                        </View>
                      ) : null}
                    </View>
                  ))}
                </FloatingStack>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Chụp Instant"
                disabled={busy || !online}
                hitSlop={7}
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
                style={{ width: 96, alignItems: 'center', gap: 4 }}
              >
                <Bubble mini theme={m?.theme ?? 5}>
                  {m?.gif && <Gif key={m.gif} id={m.gif} size={30} />}
                  <Text numberOfLines={2} style={[s.small, { color: 'white' }]}>
                    {m
                      ? (m.track ? '♫ ' : '') + (m.body || (m.track ? songName(m.track, m.song) : 'GIF'))
                      : 'Chia sẻ suy nghĩ…'}
                  </Text>
                </Bubble>
                <View>
                  <Face name={m?.name ?? name} avatar={m?.avatar ?? (m ? null : avatar)} size={60} />
                  {!m && (
                    <View
                      style={{
                        backgroundColor: c.ink,
                        borderWidth: 2,
                        borderColor: c.bg,
                        position: 'absolute',
                        right: -2,
                        bottom: -2,
                        borderRadius: 18,
                        padding: 3,
                      }}
                    >
                      <AppIcon name="add" size={14} color={c.bg} />
                    </View>
                  )}
                </View>
                <Text numberOfLines={1} style={[s.small, { color: c.ink }]}>
                  {!m || m.owner === me ? 'Note của bạn' : m.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </View>

      {panel === 'camera' ? (
        <Modal visible animationType={reduced ? 'none' : 'fade'} onRequestClose={close}>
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
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={selected ? 'Lưu' : 'Chia sẻ'}
                  onPress={share}
                  disabled={cannotShare}
                  style={({ pressed }) => ({
                    minHeight: 46,
                    minWidth: 66,
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: cannotShare ? 0.38 : pressed ? 0.6 : 1,
                  })}
                >
                  {busy ? (
                    <ActivityIndicator color={c.accent} />
                  ) : (
                    <Text style={{ color: c.accent, fontWeight: '700', fontSize: 16 }}>
                      {selected ? 'Lưu' : 'Chia sẻ'}
                    </Text>
                  )}
                </Pressable>
              ) : undefined
            }
            subtitle={
              writing
                ? new Date(now).toLocaleDateString('vi-VN', {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                  })
                : undefined
            }
            full={writing || (panel === 'viewer' && item?.kind === 'instant')}
            busy={busy}
            error={error}
            close={back}
            swipe={panel === 'viewer' ? browse : undefined}
            footer={
              writing ? (
                <Tools
                  instant={panel === 'photo'}
                  audience={audience}
                  once={once}
                  disabled={busy}
                  toggle={() => {
                    pulse();
                    setOnce(!once);
                  }}
                  open={openTool}
                  focus={() => input.current?.focus()}
                />
              ) : undefined
            }
            overlay={
              writing && tool ? (
                <ToolSheet key={tool} tool={tool} close={dismissTool}>
                  {tool === 'theme' ? (
                    <ThemeGrid
                      instant={panel === 'photo'}
                      theme={theme}
                      onTheme={(i) => {
                        setTheme(i);
                        dismissTool();
                      }}
                    />
                  ) : tool === 'emoji' ? (
                    <EmojiGrid
                      add={(emoji) => {
                        const next = appendEmoji(body, emoji, cap);
                        if (next !== null) {
                          setBody(next);
                          dismissTool();
                        } else setError('Không đủ chỗ để thêm biểu cảm.');
                      }}
                    />
                  ) : tool === 'audience' ? (
                    <AudiencePicker
                      audience={audience}
                      pick={(value) => {
                        setAudience(value);
                        dismissTool();
                      }}
                      manage={() => {
                        dismissTool();
                        circle();
                      }}
                    />
                  ) : tool === 'music' ? (
                    <MusicPicker
                      track={track}
                      initial={clip}
                      onSong={(id, label, range, tone) => {
                        setTrack(id);
                        setSong(label);
                        setClip(range);
                        if (tone !== undefined && theme === 5) setTheme(tone);
                        dismissTool();
                      }}
                    />
                  ) : (
                    <GifPicker
                      gif={gif}
                      onGif={(id) => {
                        setGif(id);
                        dismissTool();
                      }}
                    />
                  )}
                  {!!error && (
                    <Text accessibilityRole="alert" style={neutral}>
                      {error}
                    </Text>
                  )}
                </ToolSheet>
              ) : undefined
            }
          >
            {busy && !writing && <ActivityIndicator color={c.accent} />}
            {writing && (
              <>
                {panel === 'note' ? (
                  <>
                    <View
                      style={{
                        alignItems: 'center',
                        width: '100%',
                        gap: 4,
                        flexDirection: height < 440 ? 'row-reverse' : 'column',
                        justifyContent: 'center',
                      }}
                    >
                      <View style={{ alignItems: 'center', maxWidth: '94%', zIndex: 2 }}>
                        <Bubble theme={theme} focused={noteFocused}>
                          {gif && <Gif key={gif} id={gif} size={82} />}
                          <TextInput
                            ref={input}
                            value={body}
                            onChangeText={(v) => setBody(characters(v, 60))}
                            placeholder="Bạn đang nghĩ gì?"
                            placeholderTextColor="#FFFFFFB8"
                            multiline
                            {...(Platform.OS === 'web' ? { numberOfLines: 1 } : {})}
                            onFocus={() => setNoteFocused(true)}
                            onBlur={() => setNoteFocused(false)}
                            underlineColorAndroid="transparent"
                            autoFocus={!previous}
                            accessibilityLabel="Nội dung Note"
                            selectionColor="#65B8FF"
                            style={[
                              s.thought,
                              {
                                minHeight: 34,
                                maxHeight: 120,
                                ...(Platform.OS === 'web' ? webNoteField : {}),
                                padding: 3,
                                maxWidth: Math.min(288, width - 100),
                                minWidth: Math.min(204, width * 0.56),
                              },
                            ]}
                          />
                          {track && (
                            <Text numberOfLines={2} style={[s.small, { color: 'white' }]}>
                              ♫ {songName(track, song)}
                            </Text>
                          )}
                        </Bubble>
                        {(!!gif || !!body || !!track) && (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Xóa nội dung"
                            onPress={() => {
                              setBody('');
                              setGif(null);
                              setTrack(null);
                              setClip(undefined);
                              setSong(null);
                              input.current?.focus();
                            }}
                            style={{
                              position: 'absolute',
                              zIndex: 3,
                              right: -16,
                              top: -17,
                              width: 44,
                              height: 44,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <View style={{ backgroundColor: '#E5E5EA', padding: 4, borderRadius: 16 }}>
                              <AppIcon name="close" size={16} color="#161617" />
                            </View>
                          </Pressable>
                        )}
                      </View>
                      <Portrait
                        theme={theme}
                        name={name}
                        avatar={avatar}
                        size={height < 440 ? 58 : height < 640 ? 84 : 112}
                      />
                    </View>
                    {track && tool !== 'music' && (
                      <Music
                        key={[track, clip?.start, clip?.seconds].join(':')}
                        track={track}
                        song={song}
                        start={clip?.start}
                        seconds={clip?.seconds}
                      />
                    )}
                    {gif?.startsWith('giphy:') && <Text style={neutral}>Powered by GIPHY</Text>}
                  </>
                ) : (
                  <>
                    <View style={{ width: '100%' }}>
                      <InstantFrame
                        uri={dataURI(photo)}
                        theme={theme}
                        height={Math.max(165, Math.min(560, height * 0.51))}
                      />
                      <View style={{ position: 'absolute', left: 10, top: 10 }}>
                        <Pill
                          icon="camera"
                          small
                          label="Chụp lại"
                          disabled={busy}
                          action={() => {
                            setPhoto('');
                            setPanel('camera');
                          }}
                        />
                      </View>
                    </View>
                    <TextInput
                      ref={input}
                      value={body}
                      onChangeText={(v) => setBody(characters(v, 160))}
                      style={[field, { width: '100%' }]}
                      multiline
                      placeholder="Thêm chú thích…"
                      accessibilityLabel="Chú thích"
                      placeholderTextColor={c.muted}
                    />
                    <Pressable
                      accessibilityRole="switch"
                      accessibilityState={{ checked: once }}
                      disabled={busy}
                      onPress={() => {
                        pulse();
                        setOnce(!once);
                      }}
                      style={[s.row, { minHeight: 44 }]}
                    >
                      <AppIcon name={once ? 'checkmark-circle' : 'refresh'} color={c.accent} size={19} />
                      <Text style={{ color: c.accent, fontWeight: '700', fontSize: 15 }}>
                        {once ? 'Xem một lần' : 'Xem lại trong 24h'}
                      </Text>
                    </Pressable>
                  </>
                )}
                <Text style={neutral}>
                  {Array.from(body).length} / {cap} ·{' '}
                  {selected && item
                    ? timeLeft(item.expires, now)
                    : panel === 'photo' && once
                      ? 'Mỗi người chỉ được mở một lần'
                      : 'Hiển thị trong 24 giờ'}
                </Text>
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
                <InstantGallery
                  rows={panel === 'archive' ? archive : instants}
                  archive={panel === 'archive'}
                  me={me}
                  now={now}
                  busy={busy}
                  open={open}
                />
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
                    <Portrait name={item.name} avatar={item.avatar} size={90} theme={item.theme} />
                    {item.track && (
                      <Music
                        key={[item.track, item.start, item.seconds].join(':')}
                        track={item.track}
                        song={item.song}
                        start={item.start}
                        seconds={item.seconds}
                      />
                    )}
                  </>
                ) : (
                  <>
                    <InstantFrame uri={dataURI(photo)} height={height * 0.52} theme={item.theme} />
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

// The speech bubble draws the focus ring, including on web.
const webNoteField = { fieldSizing: 'content', outline: 'none' };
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
    backgroundColor: '#0968EC',
    borderRadius: 18,
    borderWidth: 2,
    borderColor: 'white',
    elevation: 5,
  },
  emoji: { width: 44, minHeight: 44, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  entry: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 18,
    padding: 12,
  },
});
