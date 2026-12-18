import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { AppIcon } from '@/shared/AppIcon';
import {
  AppState,
  FlatList,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { Badge, Button, Card, Screen, TopBar, usePalette } from '@/shared/ui';
import { PapyrusPageSkeleton } from '@/shared/PapyrusLoader';
import {
  getOnlineScholarCandidates,
  subscribeOnlineScholars,
} from '@/composition/platform';
import { radii, spacing, typography } from '@/core/theme/tokens';
import { useAuthStore } from '@/core/state/useAuthStore';
import { usePapyrusStore } from '@/core/state/usePapyrusStore';
import { useStreakStore } from '@/features/streak/state/useStreakStore';
import { getEloTier } from '@/features/room-battle/domain/elo';
import { useI18n } from '@/core/i18n';
import { dependencies } from '@/composition/dependencies';
import type {
  BattleHistoryItem,
  FriendSearchCandidate,
  LeaderboardEntry,
  LeaderboardTimeframe,
  LeaderboardTopic,
} from '@/features/leaderboard/domain/repository';

const TIME_TABS: { key: LeaderboardTimeframe; label: string }[] = [
  { key: 'week', label: 'Tuần này' },
  { key: 'month', label: 'Tháng này' },
  { key: 'all', label: 'Mọi thời' },
];

const TOPIC_CHIPS: { key: LeaderboardTopic; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'math', label: 'Toán' },
  { key: 'physics', label: 'Lý' },
  { key: 'chemistry', label: 'Hóa' },
  { key: 'biology', label: 'Sinh' },
  { key: 'history', label: 'Sử' },
  { key: 'english', label: 'Anh' },
  { key: 'science', label: 'KHTN' },
];

const PAGE_SIZE = 8;

const PlayerRow = memo(function PlayerRow({
  player,
  showAddFriend,
  addingId,
  onAddFriend,
  onOpenProfile,
}: {
  player: LeaderboardEntry;
  showAddFriend?: boolean;
  addingId?: string | null;
  onAddFriend?: (id: string) => void;
  onOpenProfile?: (id: string, isMe?: boolean) => void;
}) {
  const palette = usePalette();
  const { t } = useI18n();
  const isTop1 = player.rank === 1;
  const isTop2 = player.rank === 2;
  const isTop3 = player.rank === 3;
  let rankBg = palette.paperMuted;
  let rankFg = palette.inkMuted;
  if (isTop1) {
    rankBg = palette.goldTint;
    rankFg = palette.gold;
  } else if (isTop2) {
    rankBg = '#E2E8F0';
    rankFg = '#475569';
  } else if (isTop3) {
    rankBg = '#FFEDD5';
    rankFg = '#C2410C';
  }

  const alreadyMarkedMe =
    player.name.includes('(Bạn)') ||
    player.name.includes('(You)') ||
    /^Bạn(\s|\(|$)/i.test(player.name) ||
    /^You(\s|\(|$)/i.test(player.name);

  return (
    <Card
      style={[
        styles.playerCard,
        { backgroundColor: player.isMe ? palette.indigoTint : palette.paperRaised },
        (isTop1 || isTop2 || isTop3) && { borderLeftWidth: 4, borderLeftColor: rankFg },
        player.isMe ? { borderColor: palette.indigo, borderWidth: 1.75 } : undefined,
      ]}
    >
      <View style={styles.playerCardInner}>
        <Pressable
          accessibilityRole="button"
          disabled={!onOpenProfile}
          accessibilityLabel={onOpenProfile ? `Xem hồ sơ ${player.name}` : undefined}
          onPress={() => onOpenProfile?.(player.id, player.isMe)}
          style={({ pressed }) => [styles.playerMainTap, { opacity: pressed ? 0.78 : 1 }]}
        >
          <View style={[styles.rankBadge, { backgroundColor: rankBg }]}>
            <Text style={{ fontWeight: '800', color: rankFg, fontSize: 13 }}>{player.rank}</Text>
          </View>

          {player.avatarUrl ? (
            <Image
              source={{ uri: player.avatarUrl }}
              style={[styles.avatarImage, { borderColor: palette.indigoBorder }]}
            />
          ) : (
            <View style={[styles.avatarFallback, { backgroundColor: palette.indigoTint }]}>
              <Text style={styles.avatar}>{player.avatar}</Text>
            </View>
          )}

          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[typography.title, { color: palette.ink, fontSize: 15 }]} numberOfLines={1}>
              {player.isMe && !alreadyMarkedMe ? `${player.name}${t.leaderboard.youTag}` : player.name}
            </Text>
            <Text style={[typography.caption, { color: palette.inkMuted, marginTop: 2 }]} numberOfLines={1}>
              {player.streak} {t.home.streakDays} · {player.gamesPlayed} trận
            </Text>
          </View>

          <Text style={[typography.title, { color: palette.indigo, fontSize: 14 }]} numberOfLines={1}>
            {player.scoreLabel}
          </Text>
        </Pressable>

        {showAddFriend && !player.isMe && !player.isFriend && onAddFriend ? (
          <Pressable
            accessibilityRole="button"
            disabled={addingId === player.id}
            onPress={() => onAddFriend(player.id)}
            style={[styles.miniAddBtn, { backgroundColor: palette.indigoTint, borderColor: palette.indigo }]}
          >
            <AppIcon name="person-add-outline" size={12} color={palette.indigoDeep} />
            <Text style={{ fontSize: 11, fontWeight: '800', color: palette.indigoDeep }}>
              {addingId === player.id ? '...' : 'Kết bạn'}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </Card>
  );
});

export default function LeaderboardScreen() {
  const router = useRouter();
  const palette = usePalette();
  const user = useAuthStore((s) => s.user);
  const localScore = usePapyrusStore((s) => s.totalScore);
  const localGamesPlayed = usePapyrusStore((s) => s.gamesPlayed);
  const eloRating = usePapyrusStore((s) => s.eloRating);
  const eloTier = getEloTier(eloRating);
  const localStreak = useStreakStore((s) => s.currentStreak);
  const { t, language } = useI18n();
  const { width } = useWindowDimensions();

  const params = useLocalSearchParams<{ addFriend?: string }>();
  const [scope, setScope] = useState<'global' | 'friends'>(() =>
    params.addFriend ? 'friends' : 'global'
  );
  const [timeFilter, setTimeFilter] = useState<LeaderboardTimeframe>('week');
  const [topicFilter, setTopicFilter] = useState<LeaderboardTopic>('all');
  const [page, setPage] = useState(0);
  const [sample, setSample] = useState(false);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [battleHistory, setBattleHistory] = useState<BattleHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');

  // Friend search & add state
  const [friendQuery, setFriendQuery] = useState('');
  const [searchingFriends, setSearchingFriends] = useState(false);
  const [searchResults, setSearchResults] = useState<FriendSearchCandidate[]>([]);
  const [onlineScholars, setOnlineScholars] = useState<FriendSearchCandidate[]>([]);
  const [addingFriendId, setAddingFriendId] = useState<string | null>(null);
  const [friendNotice, setFriendNotice] = useState('');

  useEffect(() => {
    const syncOnline = () => {
      setOnlineScholars(getOnlineScholarCandidates(user?.id));
    };
    syncOnline();
    return subscribeOnlineScholars(syncOnline);
  }, [user?.id]);

  const fetchEntries = useCallback(async () => {
    if (scope === 'friends') {
      return dependencies.leaderboard.fetchFriends({
        timeframe: timeFilter,
        currentUserId: user?.id,
        currentUserName: user?.displayName ?? undefined,
        localScore,
        localGamesPlayed,
        localStreak,
      });
    }
    return dependencies.leaderboard.fetchGlobal({
      timeframe: timeFilter,
      topic: topicFilter,
      currentUserId: user?.id,
      currentUserName: user?.displayName ?? undefined,
      localScore,
      localGamesPlayed,
      localStreak,
    });
  }, [scope, timeFilter, topicFilter, user?.id, user?.displayName, localScore, localGamesPlayed, localStreak]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    setLoadError('');
    try {
      const [res, hist] = await Promise.all([
        fetchEntries(),
        dependencies.leaderboard.fetchBattleHistory(8),
      ]);
      setSample(scope === 'global' && res.source === 'offline');
      setEntries(res.entries);
      setBattleHistory(hist);
    } catch {
      setLoadError('Không thể tải bảng xếp hạng lúc này. Nhấn Thử lại để đồng bộ.');
    } finally {
      setRefreshing(false);
    }
  }, [fetchEntries, scope]);

  useEffect(() => {
    let active = true;
    void Promise.all([fetchEntries(), dependencies.leaderboard.fetchBattleHistory(8)])
      .then(([res, hist]) => {
        if (!active) return;
        setSample(scope === 'global' && res.source === 'offline');
        setEntries(res.entries);
        setBattleHistory(hist);
        setLoadError('');
      })
      .catch(() => {
        if (active) setLoadError('Không thể tải bảng xếp hạng lúc này.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchEntries, scope]);

  useFocusEffect(
    useCallback(() => {
      const timer = setInterval(() => {
        if (AppState.currentState !== 'background') {
          void handleRefresh();
        }
      }, 30_000);
      const listener = AppState.addEventListener('change', (state) => {
        if (state === 'active') void handleRefresh();
      });
      return () => {
        clearInterval(timer);
        listener.remove();
      };
    }, [handleRefresh])
  );

  const handleSearchFriends = useCallback(async () => {
    const clean = friendQuery.trim();
    if (clean.length < 2) {
      setSearchResults([]);
      setFriendNotice('Nhập ít nhất 2 ký tự tên người chơi để tìm.');
      return;
    }
    setSearchingFriends(true);
    setFriendNotice('');
    try {
      const found = await dependencies.leaderboard.searchPlayers(clean);
      setSearchResults(found);
      if (found.length === 0) {
        setFriendNotice(`Không tìm thấy người chơi phù hợp với "${clean}".`);
      }
    } finally {
      setSearchingFriends(false);
    }
  }, [friendQuery]);

  const handleAddFriend = useCallback(
    async (friendId: string) => {
      if (!user) {
        router.push('/auth');
        return;
      }
      setAddingFriendId(friendId);
      setFriendNotice('');
      try {
        const ok = await dependencies.leaderboard.addFriend(friendId);
        if (ok) {
          setFriendNotice('Đã kết bạn thành công! Đang cập nhật bảng xếp hạng bạn bè...');
          setSearchResults((prev) => prev.filter((item) => item.id !== friendId));
          await handleRefresh();
        } else {
          setFriendNotice('Không thể kết bạn lúc này. Hãy thử lại.');
        }
      } finally {
        setAddingFriendId(null);
      }
    },
    [handleRefresh, router, user]
  );

  const handledInviteRef = useRef<string | null>(null);
  useEffect(() => {
    const targetId = params.addFriend;
    if (!targetId || !user || targetId === user.id || handledInviteRef.current === targetId) {
      return;
    }
    handledInviteRef.current = targetId;
    let active = true;
    void dependencies.leaderboard.addFriend(targetId).then((ok) => {
      if (!active) return;
      if (ok) {
        setFriendNotice('Đã kết bạn qua liên kết mời thành công!');
        void handleRefresh();
      } else {
        setFriendNotice('Không thể kết bạn lúc này. Hãy thử lại.');
      }
    });
    return () => {
      active = false;
    };
  }, [handleRefresh, params.addFriend, user]);

  const shareMyFriendInvite = async () => {
    if (!user) return;
    const origin =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? window.location.origin
        : 'https://papyrus-lyart-five.vercel.app';
    const inviteLink = `${origin}/leaderboard?addFriend=${user.id}`;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(inviteLink).catch(() => undefined);
      setFriendNotice('✅ Đã sao chép liên kết kết bạn hồ sơ cá nhân của bạn!');
      return;
    }
    await Share.share({
      message: `Kết bạn với ${user.displayName} trên Papyrus: ${inviteLink}`,
    }).catch(() => undefined);
  };
  // Offline fixtures include a simulated personal result. Keep it out of the list too.
  const standings = useMemo(() => sample
    ? entries.filter(entry => !entry.isMe).map((entry, index) => ({ ...entry, rank: index + 1 }))
    : entries, [entries, sample]);
  const totalPages = Math.max(1, Math.ceil(standings.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const paged = useMemo(
    () => standings.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE),
    [standings, safePage]
  );
  const myEntry = sample ? undefined : entries.find(p => p.isMe);
  const keyExtractor = useCallback((item: LeaderboardEntry) => `${item.id}-${item.rank}`, []);
  const renderItem = useCallback(
    ({ item }: { item: LeaderboardEntry }) => (
      <PlayerRow
        player={item}
        showAddFriend={!sample && scope === 'friends' && Boolean(user)}
        addingId={addingFriendId}
        onAddFriend={(id) => void handleAddFriend(id)}
        onOpenProfile={sample ? undefined : (id, isMe) => {
          if (isMe) {
            router.push('/profile');
          } else {
            router.push({ pathname: '/user/[userId]', params: { userId: id } });
          }
        }}
      />
    ),
    [scope, sample, user, addingFriendId, handleAddFriend, router]
  );

  return (
    <Screen scroll={false} bottomNav>
      <FlatList
        data={loading ? [] : paged}
        keyExtractor={keyExtractor}
        showsVerticalScrollIndicator={false}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} tintColor={palette.indigo} />
        }
        contentContainerStyle={[
          styles.list,
          { paddingHorizontal: width < 400 ? 0 : spacing.lg, maxWidth: Math.min(width, 1024), alignSelf: 'center', width: '100%' },
        ]}
        renderItem={renderItem}
        ListHeaderComponent={
          <>
            <TopBar title={language === 'vi' ? 'Bảng xếp hạng' : 'Leaderboard'} />
            <View style={[styles.header, { backgroundColor: palette.indigoTint }]}>
              <AppIcon name="trophy-outline" size={36} color={palette.indigo} />
              <View style={{ flex: 1 }}>
                <Text accessibilityRole="header" style={[typography.heading, { color: palette.indigoDeep }]}>
                  {language === 'vi' ? 'Thành tích thi đấu' : 'Competition standings'}
                </Text>
                <Text style={[typography.caption, { color: palette.inkMuted }]}>{t.leaderboard.sub}</Text>
              </View>
            </View>

            {/* Global vs Friends Scope Switcher */}
            <View style={[styles.tabRow, { marginBottom: spacing.sm }]}>
              {([
                { key: 'global', label: language === 'vi' ? 'Toàn cầu' : 'Global', icon: 'globe-outline' as const },
                { key: 'friends', label: language === 'vi' ? 'Bạn bè' : 'Friends', icon: 'people-outline' as const },
              ] as const).map((sc) => (
                <Pressable
                  key={sc.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: scope === sc.key }}
                  onPress={() => {
                    setScope(sc.key);
                    setPage(0);
                  }}
                  style={[
                    styles.tab,
                    {
                      backgroundColor: scope === sc.key ? palette.indigo : palette.paperRaised,
                      borderColor: scope === sc.key ? palette.indigo : palette.paperMuted,
                    },
                  ]}
                >
                  <AppIcon name={sc.icon} size={15} color={scope === sc.key ? palette.onPrimary : palette.inkMuted} />
                  <Text
                    style={[
                      typography.caption,
                      { color: scope === sc.key ? palette.onPrimary : palette.ink, fontWeight: '800' },
                    ]}
                  >
                    {sc.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* Search & Add Friend Bar inside Friends tab */}
            {scope === 'friends' && (
              <Card style={{ marginBottom: spacing.md, padding: spacing.md }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: spacing.xs }}>
                  <Text style={[typography.label, { color: palette.indigo }]}>
                    TÌM & KẾT BẠN TRỰC TUYẾN
                  </Text>
                  {user ? (
                    <Pressable
                      onPress={() => void shareMyFriendInvite()}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 4,
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                        borderRadius: 10,
                        backgroundColor: palette.indigoTint,
                      }}
                    >
                      <AppIcon name="copy-outline" size={13} color={palette.indigo} />
                      <Text style={{ fontSize: 11, fontWeight: '800', color: palette.indigo }}>
                        Sao chép liên kết kết bạn của {user.displayName}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
                <Text style={[typography.caption, { color: palette.inkMuted, marginBottom: spacing.xs }]}>
                  Tìm nhanh theo tên hiển thị hoặc chạm vào tên để mở trang cá nhân.
                </Text>
                {user ? (
                  <>
                    <View style={styles.friendSearchRow}>
                      <TextInput
                        value={friendQuery}
                        onChangeText={setFriendQuery}
                        onSubmitEditing={() => void handleSearchFriends()}
                        placeholder="Nhập tên hiển thị, email hoặc dán ID bạn bè..."
                        placeholderTextColor={palette.inkMuted}
                        style={[
                          styles.friendInput,
                          { color: palette.ink, borderColor: palette.paperMuted, backgroundColor: palette.paper },
                        ]}
                      />
                      <Button
                        icon="search"
                        disabled={searchingFriends || friendQuery.trim().length < 2}
                        onPress={() => void handleSearchFriends()}
                      >
                        Tìm
                      </Button>
                    </View>

                    {/* Live Online Scholars Instant Discovery */}
                    {onlineScholars.length > 0 && searchResults.length === 0 && (
                      <View style={{ marginTop: spacing.sm, gap: 6 }}>
                        <Text style={{ fontSize: 11, fontWeight: '800', color: palette.mint }}>
                          🟢 HỌC GIẢ ĐANG TRỰC TUYẾN ({onlineScholars.length}) — CHẠM ĐỂ KẾT BẠN NGAY:
                        </Text>
                        {onlineScholars.slice(0, 6).map((cand) => (
                          <View
                            key={cand.id}
                            style={[styles.searchResultRow, { backgroundColor: palette.paper, borderColor: palette.paperMuted }]}
                          >
                            <Pressable
                              onPress={() =>
                                router.push({ pathname: '/user/[userId]', params: { userId: cand.id } })
                              }
                              style={{ flex: 1, minWidth: 0 }}
                            >
                              <Text style={[typography.body, { color: palette.ink, fontWeight: '700' }]} numberOfLines={1}>
                                {cand.displayName}
                              </Text>
                              <Text style={[typography.caption, { color: palette.inkMuted }]}>
                                {cand.eloRating} ELO · {cand.totalScore.toLocaleString('vi-VN')} XP
                              </Text>
                            </Pressable>
                            <Pressable
                              accessibilityRole="button"
                              disabled={addingFriendId === cand.id}
                              onPress={() => void handleAddFriend(cand.id)}
                              style={[styles.addFriendBtn, { backgroundColor: palette.indigo }]}
                            >
                              <AppIcon name="person-add" size={14} color={palette.onPrimary} />
                              <Text style={{ color: palette.onPrimary, fontSize: 12, fontWeight: '800' }}>
                                {addingFriendId === cand.id ? '...' : 'Kết bạn'}
                              </Text>
                            </Pressable>
                          </View>
                        ))}
                      </View>
                    )}
                    {!!friendNotice && (
                      <Text style={[typography.caption, { color: palette.indigo, marginTop: spacing.xs }]}>
                        {friendNotice}
                      </Text>
                    )}
                    {searchResults.length > 0 && (
                      <View style={{ marginTop: spacing.sm, gap: spacing.xs }}>
                        {searchResults.map((cand) => (
                          <View
                            key={cand.id}
                            style={[styles.searchResultRow, { backgroundColor: palette.paper, borderColor: palette.paperMuted }]}
                          >
                            <Pressable
                              onPress={() =>
                                router.push({ pathname: '/user/[userId]', params: { userId: cand.id } })
                              }
                              style={{ flex: 1, minWidth: 0 }}
                            >
                              <Text style={[typography.body, { color: palette.ink, fontWeight: '700' }]} numberOfLines={1}>
                                {cand.displayName}
                              </Text>
                              <Text style={[typography.caption, { color: palette.inkMuted }]}>
                                {cand.eloRating} ELO · {cand.totalScore.toLocaleString('vi-VN')} XP
                              </Text>
                            </Pressable>
                            <Pressable
                              accessibilityRole="button"
                              disabled={addingFriendId === cand.id}
                              onPress={() => void handleAddFriend(cand.id)}
                              style={[styles.addFriendBtn, { backgroundColor: palette.indigo }]}
                            >
                              <AppIcon name="person-add" size={14} color={palette.onPrimary} />
                              <Text style={{ color: palette.onPrimary, fontSize: 12, fontWeight: '800' }}>
                                {addingFriendId === cand.id ? '...' : 'Kết bạn'}
                              </Text>
                            </Pressable>
                          </View>
                        ))}
                      </View>
                    )}
                  </>
                ) : (
                  <Button icon="log-in-outline" onPress={() => router.push('/auth')} fullWidth>
                    Đăng nhập để kết bạn & xem bảng xếp hạng bạn bè
                  </Button>
                )}
              </Card>
            )}

            {loadError ? (
              <Card style={{ marginBottom: spacing.sm, borderColor: palette.danger, borderWidth: 1 }}>
                <Text style={[typography.caption, { color: palette.danger, marginBottom: spacing.xs }]}>
                  {loadError}
                </Text>
                <Button variant="secondary" icon="refresh" onPress={() => void handleRefresh()}>
                  Thử lại
                </Button>
              </Card>
            ) : null}

            {/* Compact Timeframe Segmented Control */}
            <View style={[styles.timeSegmentedBar, { backgroundColor: palette.paperSoft }]}>
              {TIME_TABS.map((tab) => {
                const active = timeFilter === tab.key;
                return (
                  <Pressable
                    key={tab.key}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      setTimeFilter(tab.key);
                      setPage(0);
                    }}
                    style={[
                      styles.timeSegmentBtn,
                      { backgroundColor: active ? palette.indigo : 'transparent' },
                    ]}
                  >
                    <Text
                      style={[
                        typography.caption,
                        { color: active ? palette.onPrimary : palette.ink, fontWeight: active ? '800' : '700' },
                      ]}
                    >
                      {language === 'vi' ? tab.label : ({ week: 'Week', month: 'Month', all: 'All time' })[tab.key]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={{ flexDirection: width >= 700 ? 'row' : 'column', gap: 8, marginBottom: 12 }}>
              {myEntry && (
                <Card color={palette.indigoTint} onPress={() => router.push('/profile')}
                  containerStyle={width >= 700 ? { flex: 1 } : undefined}
                  style={[styles.myRank, { borderColor: palette.indigoBorder }]}>
                  <Text style={[typography.heading, { color: palette.indigo }]}>#{myEntry.rank}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.title, { color: palette.ink }]}>{myEntry.scoreLabel}</Text>
                    <Text style={[typography.caption, { color: palette.inkMuted }]}>{eloTier.badge} {eloRating} ELO</Text>
                  </View>
                  <AppIcon name="chevron-forward" size={18} color={palette.indigo} />
                </Card>
              )}
              {!sample && <Card style={[styles.streakCard, width >= 700 && { flex: 1 }]}>
                <AppIcon name="flame" size={22} color={palette.gold} />
                <View style={{ flex: 1 }}>
                  <Text style={[typography.title, { color: palette.ink }]}>
                    {localStreak > 0 ? (language === 'vi' ? `Chuỗi ${localStreak} ngày` : `${localStreak} day streak`) : (language === 'vi' ? 'Chưa có chuỗi ngày học' : 'No study streak yet')}
                  </Text>
                  <Text style={[typography.caption, { color: palette.inkMuted }]}>{language === 'vi' ? 'Chuỗi ngày học của bạn' : 'Your study streak'}</Text>
                </View>
              </Card>}
              {sample && <Text accessibilityLiveRegion="polite" style={[typography.body, { flexShrink: 1, color: palette.gold }]}>
                {language === 'vi' ? 'Dữ liệu minh họa · Chưa tải được thứ hạng trực tuyến.' : 'Sample data · Live rankings unavailable.'}
              </Text>}
            </View>

            {/* Recent Personal Battle History */}
            {battleHistory.length > 0 && (
              <Card style={{ marginBottom: spacing.md, padding: spacing.md }}>
                <Text style={[typography.label, { color: palette.indigo, marginBottom: 8 }]}>
                  LỊCH SỬ TRẬN ĐẤU GẦN ĐÂY ({battleHistory.length})
                </Text>
                {battleHistory.slice(0, 3).map((item) => (
                  <View
                    key={item.matchId}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingVertical: 6,
                      borderBottomWidth: 1,
                      borderBottomColor: palette.paperMuted,
                    }}
                  >
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[typography.caption, { color: palette.ink, fontWeight: '700' }]} numberOfLines={1}>
                        {item.label} vs {item.opponentOrPlayers}
                      </Text>
                      <Text style={{ fontSize: 11, color: palette.inkMuted }}>
                        {new Date(item.playedAt).toLocaleDateString('vi-VN')} · {item.myScore}đ
                      </Text>
                    </View>
                    <Badge tone={item.outcome === 'win' ? 'success' : item.outcome === 'forfeit' ? 'danger' : 'neutral'}>
                      {item.outcome === 'win'
                        ? `Thắng${item.eloDelta ? ` (+${item.eloDelta})` : ''}`
                        : item.outcome === 'forfeit'
                          ? 'Bỏ cuộc'
                          : item.outcome === 'draw'
                            ? 'Hòa'
                            : `Thua${item.eloDelta ? ` (${item.eloDelta})` : ''}`}
                    </Badge>
                  </View>
                ))}
              </Card>
            )}

            {/* Topic filter chips (Global only) */}
            {scope === 'global' && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipScroll}>
                {TOPIC_CHIPS.map((chip) => {
                  const selected = topicFilter === chip.key;
                  return (
                    <Pressable
                      key={chip.key}
                      accessibilityRole="tab"
                      accessibilityState={{ selected }}
                      onPress={() => {
                        setTopicFilter(chip.key);
                        setPage(0);
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: selected ? palette.indigo : palette.paperRaised,
                          borderColor: selected ? palette.indigo : palette.paperMuted,
                          borderWidth: 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.caption,
                          { color: selected ? palette.onPrimary : palette.ink, fontWeight: '700' },
                        ]}
                      >
                        {chip.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}

            <Text style={[typography.title, { color: palette.ink, marginTop: spacing.md, marginBottom: spacing.sm }]}>
              {scope === 'friends' ? (language === 'vi' ? 'Bạn bè và đối thủ' : 'Friends and rivals') : (language === 'vi' ? 'Thứ hạng' : 'Standings')}
            </Text>
          </>
        }
        ListEmptyComponent={
          loading ? (
            <View style={{ paddingVertical: spacing.md }}>
              <PapyrusPageSkeleton variant="leaderboard" />
            </View>
          ) : (
            <View style={{ alignItems: 'center', paddingVertical: spacing.xxl }}>
              <AppIcon name="trophy-outline" size={34} color={palette.inkMuted} />
              <Text style={[typography.caption, { color: palette.inkMuted, marginTop: spacing.sm }]}>
                Chưa có dữ liệu cho bộ lọc này
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          !loading && totalPages > 1 ? (
            <View style={styles.pagination}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Trang trước"
                accessibilityState={{ disabled: safePage === 0 }}
                onPress={() => setPage((p) => Math.max(0, p - 1))}
                disabled={safePage === 0}
                style={[styles.pageBtn, { opacity: safePage === 0 ? 0.4 : 1, backgroundColor: palette.paperMuted }]}
              >
                <AppIcon name="chevron-back" size={18} color={palette.ink} />
              </Pressable>
              {Array.from({ length: totalPages }, (_, i) => (
                <Pressable
                  key={i}
                  accessibilityRole="button"
                  accessibilityLabel={`Trang ${i + 1}`}
                  accessibilityState={{ selected: safePage === i }}
                  onPress={() => setPage(i)}
                  style={[
                    styles.pageBtn,
                    { backgroundColor: safePage === i ? palette.indigo : palette.paperMuted },
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      { color: safePage === i ? palette.onPrimary : palette.ink, fontWeight: '700' },
                    ]}
                  >
                    {i + 1}
                  </Text>
                </Pressable>
              ))}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Trang sau"
                accessibilityState={{ disabled: safePage >= totalPages - 1 }}
                onPress={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                disabled={safePage >= totalPages - 1}
                style={[
                  styles.pageBtn,
                  { opacity: safePage >= totalPages - 1 ? 0.4 : 1, backgroundColor: palette.paperMuted },
                ]}
              >
                <AppIcon name="chevron-forward" size={18} color={palette.ink} />
              </Pressable>
            </View>
          ) : (
            <View style={{ height: spacing.xxl }} />
          )
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: spacing.xxl },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, borderRadius: 16, marginBottom: 14 },
  tabRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
  },
  timeSegmentedBar: {
    flexDirection: 'row',
    gap: 4,
    padding: 3,
    borderRadius: 10,
    marginBottom: spacing.sm,
  },
  timeSegmentBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    borderRadius: 8,
  },
  friendSearchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  friendInput: {
    flex: 1,
    minHeight: 46,
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    fontSize: 14,
  },
  searchResultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  addFriendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: 10,
  },
  streakCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md },
  medal: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  myRank: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  chipScroll: { gap: spacing.sm, paddingVertical: 2, paddingRight: spacing.md },
  chip: { paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: 10 },
  playerCard: { padding: 0, borderRadius: 0, borderWidth: 0, borderBottomWidth: 1 },
  playerCardInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  playerMainTap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  rankBadge: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  avatarFallback: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  avatarImage: { width: 36, height: 36, borderRadius: 18, borderWidth: 1 },
  avatar: { fontSize: 18 },
  miniAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  pagination: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm, paddingVertical: spacing.xl },
  pageBtn: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
