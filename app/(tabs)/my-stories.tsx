import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { Link, router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getStories, deleteStory } from '../../services/storage';
import { getProgress } from '../../services/storage';
import { useLanguage } from '../../hooks/useLanguage';
import { CartoonScreen } from '../../components/ui/CartoonScreen';
import { ClayIcon, type ClayIconName } from '../../components/ui/ClayIcon';
import { ClayFrame, type ClayFrameTone } from '../../components/ui/ClayFrame';
import { SCENE_BACKGROUNDS, SCENE_PHONE, SCENE_SHIFT_Y } from '../../constants/sceneBackgrounds';
import { COLORS } from '@/constants/theme';
import type { Story, Progress } from '../../types';

type Tab = 'created' | 'recorded' | 'checkins';

const TABS: { key: Tab; labelKey: string; icon: ClayIconName; tone: ClayFrameTone }[] = [
  { key: 'created', labelKey: 'myStories.tab.created', icon: 'starBig', tone: 'lemon' },
  { key: 'recorded', labelKey: 'myStories.tab.recorded', icon: 'mic', tone: 'peach' },
  { key: 'checkins', labelKey: 'myStories.tab.checkins', icon: 'tent', tone: 'mint' },
];

// Colored glass behind the selected tile, so the active tab reads at a glance.
const ACTIVE_GLASS: Record<ClayFrameTone, string> = {
  cream: COLORS.cardSoft,
  peach: COLORS.orangeLight,
  pink: COLORS.pinkLight,
  grape: COLORS.purpleLight,
  mint: COLORS.mintLight,
  sky: COLORS.skyBlueLight,
  lemon: COLORS.yellowLight,
};

const BADGES = [
  { key: 'flag', emoji: '🚩', labelKey: 'badge.flag' },
  { key: 'bronze', emoji: '🏅', labelKey: 'badge.bronze' },
  { key: 'silver', emoji: '🥈', labelKey: 'badge.silver' },
  { key: 'gold', emoji: '🥇', labelKey: 'badge.gold' },
];

export default function MyStoriesScreen() {
  const { t } = useLanguage();
  /**
   * v100: landscape needed a manual 16pt top pad (SafeAreaView skips the top
   * edge). v133 feedback: in PORTRAIT the tab bar sat under the status bar /
   * Dynamic Island, so use the measured top inset there.
   */
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const insets = useSafeAreaInsets();
  const topPad = isLandscape ? 16 : insets.top;
  const [tab, setTab] = useState<Tab>('created');
  const [stories, setStories] = useState<Story[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);

  const loadData = useCallback(async () => {
    const [all, prog] = await Promise.all([getStories(), getProgress()]);
    setStories(all);
    setProgress(prog);
  }, []);

  // #6 同步：从打卡/创作页返回时刷新，否则切 tab 不重新读，列表与故事库对不上
  useFocusEffect(useCallback(() => { loadData(); }, [loadData]));

  const filtered = stories.filter(s => {
    if (tab === 'created') return s.type === 'ai_generated';
    if (tab === 'recorded') return s.type === 'recorded';
    return false;
  });

  const fmtDuration = (sec: number) => {
    if (!sec) return '';
    const m = Math.floor(sec / 60);
    return m > 0 ? `${m} ${t('common.minute')}` : `${sec} ${t('common.second')}`;
  };

  const fmtDate = (iso: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const handleDelete = (id: string) => {
    Alert.alert(t('myStories.confirmTitle'), t('myStories.confirmMsg'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          await deleteStory(id);
          loadData();
        },
      },
    ]);
  };

  /**
   * v99 反馈 #3：整张卡片都是「进入故事」的点击区，右侧那颗按钮是「立刻播放」。
   * 删除从按钮行里撤掉，改成「长按卡片」——避免孩子误触把故事删掉。
   */
  const handleOpen = (id: string) => {
    router.push(`/story/${id}`);
  };

  const handlePlay = (id: string) => {
    router.push(`/story/${id}?autoplay=1`);
  };

  // ---- AI生成 ----
  const renderCreatedItem = ({ item }: { item: Story }) => (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.85}
      onPress={() => handleOpen(item.id)}
      onLongPress={() => handleDelete(item.id)}
      delayLongPress={600}
    >
      <View style={styles.cardMain}>
        <Text style={styles.cardTitle} numberOfLines={1}>{item.title}</Text>
        <Text style={styles.cardMeta}>{fmtDate(item.createdAt)}</Text>
        <Text style={styles.cardMeta}>{fmtDuration(item.duration)}</Text>
      </View>
      <TouchableOpacity
        style={styles.playBtn}
        onPress={() => handlePlay(item.id)}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <Text style={styles.playBtnText}>▶ {t('myStories.playNow')}</Text>
      </TouchableOpacity>
    </TouchableOpacity>
  );

  // ---- 我的录音 ----
  const renderRecordedItem = ({ item }: { item: Story }) => (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.85}
      onPress={() => handleOpen(item.id)}
      onLongPress={() => handleDelete(item.id)}
      delayLongPress={600}
    >
      <View style={styles.cardMain}>
        <Text style={styles.cardTitle} numberOfLines={1}>{item.title}</Text>
        <Text style={styles.cardMeta}>{fmtDate(item.createdAt)}</Text>
        <Text style={styles.cardMeta}>{fmtDuration(item.duration)}</Text>
      </View>
      <TouchableOpacity
        style={styles.playBtn}
        onPress={() => handlePlay(item.id)}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <Text style={styles.playBtnText}>▶ {t('myStories.playNow')}</Text>
      </TouchableOpacity>
    </TouchableOpacity>
  );

  // ---- 旅行打卡 ----
  const renderCheckin = ({ item }: { item: Progress['checkIns'][number] }) => (
    <View style={styles.card}>
      <View style={styles.cardMain}>
        <Text style={styles.cardTitle} numberOfLines={1}>{item.location}</Text>
        <Text style={styles.cardMeta}>{fmtDate(item.date)}</Text>
      </View>
    </View>
  );

  const EmptyState = ({ emoji, text }: { emoji: string; text: string }) => (
    <View style={styles.empty}>
      <Text style={styles.emptyEmoji}>{emoji}</Text>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );

  // Created tab: turn the cold empty state into an expectation — a sample card that
  // taps straight into Create, so new users see what a finished story will look like.
  const CreatedEmptyState = () => (
    <View style={[styles.empty, styles.emptyCreated]}>
      <Text style={styles.emptyEmoji}>📝</Text>
      <Text style={styles.emptyText}>{t('myStories.empty.created')}</Text>
      <TouchableOpacity
        style={styles.sampleCard}
        activeOpacity={0.8}
        onPress={() => router.push('/(tabs)/create')}
      >
        <View style={styles.sampleIcon}>
          <ClayIcon name="starBig" size={38} />
        </View>
        <View style={styles.cardMain}>
          <Text style={styles.cardTitle}>{t('myStories.empty.sampleTitle')}</Text>
          <Text style={styles.cardMeta}>{t('myStories.empty.sampleMeta')}</Text>
        </View>
        <View style={styles.samplePlay}>
          <Text style={styles.samplePlayText}>▶</Text>
        </View>
      </TouchableOpacity>
      <Text style={styles.emptyHint}>{t('myStories.empty.createdHint')}</Text>
    </View>
  );

  /** 卡片操作说明：点一下进去听、长按删除（删除不再做成按钮，避免误触） */
  const ListHint = () => <Text style={styles.listHint}>{t('myStories.listHint')}</Text>;

  // Scene background only in true landscape; iPad portrait keeps the original layout
  const isWide = width >= 768 && isLandscape;

  return (
    <CartoonScreen
      gradient="day"
      decor={false}
      wide={false}
      backgroundSource={isWide ? SCENE_BACKGROUNDS.stories : undefined}
      backgroundSourcePhone={isWide ? SCENE_PHONE.stories : undefined}
      backgroundResizeMode="cover"
      backgroundShiftY={isWide ? SCENE_SHIFT_Y : undefined}
      sceneBreath={isWide}
      safeBottom={false}
    >
      <View style={[styles.container, { paddingTop: topPad }, isWide && styles.containerWide]}>
      {/* Tab grid: three big clay tiles so kids can see and tap each section clearly. */}
      <View style={[styles.tabGrid, isWide && styles.tabGridWide]}>
        {TABS.map(tabItem => {
          const active = tab === tabItem.key;
          return (
            <TouchableOpacity
              key={tabItem.key}
              activeOpacity={0.85}
              onPress={() => setTab(tabItem.key)}
              style={styles.tabSlot}
            >
              <ClayFrame
                tone={tabItem.tone}
                nails={false}
                glassColor={active ? ACTIVE_GLASS[tabItem.tone] : undefined}
                style={[styles.tabFrame, active && styles.tabFrameActive]}
                innerStyle={[styles.tabInner, isWide && styles.tabInnerWide]}
              >
                <ClayIcon
                  name={tabItem.icon}
                  size={isWide ? 54 : 44}
                  style={active ? undefined : styles.tabIconIdle}
                />
                <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>
                  {t(tabItem.labelKey)}
                </Text>
              </ClayFrame>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Content */}
      {tab === 'created' && (
        <FlatList
          data={filtered}
          keyExtractor={item => item.id}
          renderItem={renderCreatedItem}
          ListHeaderComponent={filtered.length > 0 ? <ListHint /> : null}
          contentContainerStyle={filtered.length === 0 ? { flex: 1 } : undefined}
          ListEmptyComponent={<CreatedEmptyState />}
        />
      )}

      {tab === 'recorded' && (
        <View style={{ flex: 1 }}>
          <FlatList
            data={filtered}
            keyExtractor={item => item.id}
            renderItem={renderRecordedItem}
            ListHeaderComponent={filtered.length > 0 ? <ListHint /> : null}
            contentContainerStyle={filtered.length === 0 ? { flex: 1 } : undefined}
            ListEmptyComponent={
              <EmptyState emoji="🎤" text={t('myStories.empty.recorded')} />
            }
          />
          <Link href="/(tabs)/record" asChild>
            <TouchableOpacity style={styles.recordBtn}>
              <Text style={styles.recordBtnText}>🎤 {t('myStories.startRecord')}</Text>
            </TouchableOpacity>
          </Link>
        </View>
      )}

      {tab === 'checkins' && (
        <View style={{ flex: 1 }}>
          {/* 勋章墙 */}
          <View style={styles.badgeSection}>
            <Text style={styles.badgeTitle}>🏆 {t('myStories.badgeWall')}</Text>
            <View style={styles.badgeRow}>
              {BADGES.map(b => {
                // travel-checkin 存储的 badges 是 emoji 串（🚩🏅🥈🥇），故按 emoji 比对（之前误用 key 永不命中）
                const earned = progress?.badges.includes(b.emoji);
                return (
                  <View key={b.key} style={[styles.badge, !earned && styles.badgeLocked]}>
                    <Text style={[styles.badgeEmoji, !earned && styles.badgeEmojiLocked]}>
                      {b.emoji}
                    </Text>
                    <Text style={[styles.badgeLabel, !earned && styles.badgeLabelLocked]}>
                      {t(b.labelKey)}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>

          {/* 打卡列表 */}
          <FlatList
            data={progress?.checkIns ?? []}
            keyExtractor={(item, i) => item.location + item.date + i}
            renderItem={renderCheckin}
            contentContainerStyle={(progress?.checkIns?.length ?? 0) === 0 ? { flex: 1 } : undefined}
            ListEmptyComponent={
              <EmptyState emoji="🚩" text={t('myStories.empty.checkins')} />
            }
          />
        </View>
      )}
      </View>
    </CartoonScreen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  // iPad landscape: content column on the right, static scene on the left (beach)
  containerWide: {
    width: '52%',
    maxWidth: 620,
    alignSelf: 'flex-end',
    marginRight: 18,
  },
  // Three clay tiles: each holds an icon + label; the active one is enlarged
  // and tinted so pre-readers can tell which section they are in.
  tabGrid: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    maxWidth: 820,
    alignSelf: 'center',
    paddingHorizontal: 16,
    marginBottom: 4,
  },
  tabGridWide: {
    gap: 18,
    paddingHorizontal: 0,
    marginTop: 6,
    marginBottom: 10,
  },
  tabSlot: {
    flex: 1,
  },
  tabFrame: {
    width: '100%',
  },
  tabFrameActive: {
    transform: [{ scale: 1.04 }],
    borderWidth: 2,
    borderColor: COLORS.pink,
  },
  tabInner: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 96,
    paddingVertical: 10,
    gap: 4,
  },
  tabInnerWide: {
    minHeight: 116,
  },
  tabIconIdle: {
    opacity: 0.62,
  },
  tabLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#A8988A',
    textAlign: 'center',
  },
  tabLabelActive: {
    color: COLORS.text,
    fontSize: 14,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    /** iPad 横屏：卡片限宽居中 */
    width: '100%', maxWidth: 820, alignSelf: 'center',
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 18,
    padding: 14,
    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.06)',
    elevation: 2,
  },
  cardMain: {
    flex: 1,
    marginRight: 8,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#3D3229',
    marginBottom: 4,
  },
  cardMeta: {
    fontSize: 12,
    color: '#A8988A',
    marginBottom: 2,
  },
  listHint: {
    width: '100%',
    maxWidth: 820,
    alignSelf: 'center',
    paddingHorizontal: 20,
    marginTop: 12,
    fontSize: 12,
    color: '#A8988A',
  },
  /** 「立刻播放」胶囊按钮（点卡片本身是进入故事页，两者职责分开） */
  playBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: '#F2827F',
    marginLeft: 8,
  },
  playBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFF',
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
  },
  // Created tab shows a sample card, so lift the group up and center it.
  emptyCreated: {
    paddingTop: 20,
    paddingHorizontal: 16,
  },
  emptyEmoji: {
    fontSize: 56,
    marginBottom: 12,
  },
  emptyText: {
    fontSize: 14,
    color: '#BBB',
    textAlign: 'center',
  },
  // Faded sample card: looks like a real story card but taps into Create.
  sampleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFDF7',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#EADCCB',
    borderRadius: 18,
    padding: 14,
    marginTop: 24,
    opacity: 0.9,
  },
  sampleIcon: { marginRight: 12 },
  samplePlay: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F6E3DF',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  samplePlayText: { fontSize: 16, color: '#F2827F' },
  emptyHint: {
    fontSize: 13,
    color: '#C4A98E',
    textAlign: 'center',
    marginTop: 16,
  },
  recordBtn: {
    marginHorizontal: 16,
    marginVertical: 12,
    backgroundColor: '#F2827F',
    borderRadius: 18,
    paddingVertical: 14,
    alignItems: 'center',
  },
  recordBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFF',
  },
  badgeSection: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 18,
    padding: 14,
  },
  badgeTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#3D3229',
    marginBottom: 12,
  },
  badgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  badge: {
    alignItems: 'center',
    width: 72,
  },
  badgeLocked: {
    opacity: 0.35,
  },
  badgeEmoji: {
    fontSize: 36,
    marginBottom: 4,
  },
  badgeEmojiLocked: {
    filter: 'grayscale(100%)',
  },
  badgeLabel: {
    fontSize: 11,
    color: '#7A6A5D',
    fontWeight: '500',
  },
  badgeLabelLocked: {
    color: '#BBB',
  },
});
