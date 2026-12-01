import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  TextInput,
  Alert,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import {
  useAudioRecorder,
  RecordingPresets,
  setAudioModeAsync,
  requestRecordingPermissionsAsync,
} from 'expo-audio';
import { Directory, File, Paths } from 'expo-file-system';
import { saveStory, getStories, deleteStory } from '../../services/storage';
import { playLocalFile, stopClonedAudio } from '../../services/clonedVoicePlayback';
import { stopStory } from '../../services/playback';
import { transcribeAudio } from '../../services/voiceClone';
import { useLanguage } from '../../hooks/useLanguage';
import { useEntitlement } from '../../hooks/useEntitlement';
import { CartoonScreen } from '../../components/ui/CartoonScreen';
import { SceneRaccoLayer } from '../../components/ui/SceneRaccoLayer';
import { SCENE_BACKGROUNDS, SCENE_PHONE, SCENE_SHIFT_Y } from '../../constants/sceneBackgrounds';
import { ClayIcon } from '../../components/ui/ClayIcon';
import Racco from '@/components/common/Racco';
import { useRaccoGuide } from '@/hooks/useRaccoGuide';
import { COLORS, FONT } from '@/constants/theme';
import type { Story, Language } from '../../types';

type Step = 'record' | 'process' | 'edit';

export default function RecordScreen() {
  const { t, language } = useLanguage();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const isWide = screenW >= 768 && screenW > screenH;
  // 免费版门禁：录音创作故事是会员专属功能（与 AI 生成同属会员权益），免费用户整页拦截。
  // snapshot 还在加载（null）时先不锁，等权益判定回来再决定，避免会员被闪一下锁定屏。
  const { snapshot } = useEntitlement();
  const locked = snapshot ? !snapshot.premium : false;
  const [step, setStep] = useState<Step>('record');
  const [recording, setRecording] = useState(false);
  const [duration, setDuration] = useState(0);
  const [uri, setUri] = useState<string | null>(null);
  const [transcript, setTranscript] = useState('');
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);

  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timerStart = useRef(0);

  // 历史录音目录：录音页下方列出每次录音的标题 / 日期 / 时长，可直接试听、删除
  const [recordings, setRecordings] = useState<Story[]>([]);
  const [previewId, setPreviewId] = useState<string | null>(null);

  // 小浣熊向导：进页面说一句"轮到你讲啦，我听着呢"
  const guide = useRaccoGuide({ autoKey: 'e1', autoDelay: 1000, enterFrom: 'bottom', gesture: 'wave' });

  const loadRecordings = useCallback(async () => {
    try {
      const all = await getStories();
      const recs = all
        .filter((s) => s.type === 'recorded')
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setRecordings(recs);
    } catch {
      /* 读取异常保持空列表 */
    }
  }, []);

  // 每次回到本页刷新（保存新录音返回、或从别处删除后）；离开本 tab 时停掉试听
  useFocusEffect(
    useCallback(() => {
      loadRecordings();
      return () => {
        stopClonedAudio();
        setPreviewId(null);
      };
    }, [loadRecordings])
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      stopClonedAudio(); // 离开时停掉试听
    };
  }, []);

  const togglePreview = async (story: Story) => {
    if (!story.audioUri) return;
    if (recording) return; // 录音进行中不打断
    if (previewId === story.id) {
      stopClonedAudio();
      setPreviewId(null);
      return;
    }
    stopClonedAudio();
    const ok = await playLocalFile(story.audioUri, () => setPreviewId(null));
    setPreviewId(ok ? story.id : null);
  };

  const confirmDelete = (story: Story) => {
    Alert.alert(
      language === 'en' ? 'Delete recording?' : '删除这段录音？',
      story.title,
      [
        { text: language === 'en' ? 'Cancel' : '取消', style: 'cancel' },
        {
          text: language === 'en' ? 'Delete' : '删除',
          style: 'destructive',
          onPress: async () => {
            if (previewId === story.id) {
              stopClonedAudio();
              setPreviewId(null);
            }
            await deleteStory(story.id);
            await loadRecordings();
          },
        },
      ],
    );
  };

  const startRecording = async () => {
    try {
      // 录音前先把还在响的提示音 / 试听停干净（否则录进去、或会话切不过去录不到音）
      stopStory();
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(t('record.permFail'), t('record.micPerm'));
        return;
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        shouldPlayInBackground: false,
      });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      setRecording(true);
      setStep('record');
      setDuration(0);
      timerStart.current = Date.now();
      timerRef.current = setInterval(() => {
        setDuration(Math.floor((Date.now() - timerStart.current) / 1000));
      }, 1000);
    } catch (err: any) {
      console.error('[record] start failed:', err);
      Alert.alert(t('record.permFail'), String(err?.message || err));
    }
  };

  const stopRecording = async () => {
    try {
      await audioRecorder.stop();
      if (timerRef.current) clearInterval(timerRef.current);
      const u = audioRecorder.uri || null;
      setUri(u);
      setRecording(false);
      if (!u) {
        Alert.alert(t('record.noFile'));
        return;
      }
      // 录音过短几乎必然 ASR 识别为空，提前提示
      if (duration > 0 && duration < 2) {
        setTranscript('');
        setStep('edit');
        Alert.alert(t('record.tooShort'), t('record.tooShortMsg'));
        return;
      }
      // 自动转文字
      setStep('process');
      const text = await transcribeAudio(u);
      setTranscript(text || '');
      if (!text) {
        Alert.alert(t('record.noTranscript'));
      }
      setStep('edit');
    } catch (err: any) {
      console.error('[record] stop failed:', err);
      setRecording(false);
      Alert.alert(t('record.permFail'), String(err?.message || err));
    }
  };

  const handleSave = async () => {
    if (saving) return;
    if (!uri) return;
    setSaving(true);
    try {
      const id = `rec_${Date.now()}`;
      // 把录音从缓存复制到 documents，保证长期保留。
      // ★ 修复：SDK57 真机上顶层 FileSystem.documentDirectory 可能返回空（克隆音频落盘已踩过同一坑），
      //   旧代码拼字符串会得到 "nullrecordings/xxx.m4a" 的坏路径；更糟的是 .catch(()=>{}) 把
      //   复制失败静默吞掉，坏路径照样写进 story.audioUri → 这条录音之后永远播不出来。
      //   改用 expo-file-system/next 的 Paths.document + Directory/File，失败则退回缓存原件。
      let finalUri = uri;
      try {
        const dir = new Directory(Paths.document, 'recordings');
        if (!dir.exists) dir.create();
        const src = new File(uri);
        const dest = new File(dir, `${id}.m4a`);
        if (src.exists) {
          if (dest.exists) dest.delete();
          src.copy(dest);
          finalUri = dest.uri;
        }
      } catch (copyErr) {
        // 复制失败不再静默：退回缓存原件，至少本次能正常播放
        console.warn('[record] copy to documents failed, fallback to cache:', copyErr);
      }
      const finalTitle =
        title.trim() ||
        `${language === 'zh' ? '我的故事' : 'My Story'} ${new Date().toLocaleDateString()}`;
      const story: Story = {
        id,
        title: finalTitle,
        content: transcript.trim() || t('record.noTranscript'),
        language: (language === 'zh' ? 'zh' : 'en') as Language,
        type: 'recorded',
        tags: [],
        duration,
        audioUri: finalUri,
        createdAt: new Date().toISOString(),
      };
      await saveStory(story);
      router.back();
    } catch (err: any) {
      console.error('[record] save failed:', err);
      Alert.alert(t('record.permFail'), String(err?.message || err));
      setSaving(false);
    }
  };

  const raccoState = recording ? 'listening' : 'idle';
  const fmt = (s: number) => {
    const m = Math.floor(s / 60);
    const ss = s % 60;
    return `${m}:${String(ss).padStart(2, '0')}`;
  };
  const formatDate = (iso: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    return language === 'en'
      ? `${d.getMonth() + 1}/${d.getDate()}`
      : d.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' });
  };
  const totalSec = recordings.reduce((sum, r) => sum + (r.duration || 0), 0);

  if (locked) {
    return (
      <CartoonScreen
        gradient="day"
        decor={false}
        wide={false}
        backgroundSource={isWide ? SCENE_BACKGROUNDS.record : undefined}
        backgroundSourcePhone={isWide ? SCENE_PHONE.record : undefined}
        backgroundResizeMode="cover"
        sceneBreath={isWide}
        safeBottom={false}
      >
        <View style={[styles.lockedWrap, isWide && styles.lockedWrapWide]}>
          {/* Semi-transparent card keeps the gate copy readable on top of the scene. */}
          <View style={[styles.lockedCard, isWide && styles.lockedCardWide]}>
            {/* v134 feedback: a raccoon above the star makes the paywall warmer and on-brand. */}
            <Racco state="listening" size={112} anim="listen" />
            {/* 免费版锁屏：用 starBig（会员权益）替代不存在的 lock 图标，避免 source=undefined */}
            <ClayIcon name="starBig" size={52} style={styles.lockedStar} />
            <Text style={styles.lockedTitle}>{t('gate.storyFreeTitle')}</Text>
            <Text style={styles.lockedMsg}>{t('gate.storyFreeMsg')}</Text>
            <TouchableOpacity
              style={styles.lockedBtn}
              onPress={() => router.push('/(parent)/subscription?plan=yearly')}
            >
              <Text style={styles.lockedBtnText}>{t('gate.viewPlans')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </CartoonScreen>
    );
  }

  return (
    <View style={styles.root}>
    <CartoonScreen
      gradient="day"
      decor={false}
      wide={false}
      backgroundSource={isWide ? SCENE_BACKGROUNDS.record : undefined}
      backgroundSourcePhone={isWide ? SCENE_PHONE.record : undefined}
      backgroundResizeMode="cover"
      backgroundShiftY={isWide ? SCENE_SHIFT_Y : undefined}
      sceneBreath={isWide}
      safeBottom={false}
    >
      <ScrollView contentContainerStyle={[styles.content, isWide && styles.contentWide]}>
        <Text style={styles.title}>{t('record.title')}</Text>
        {/* 说明用途：这个页面到底是干嘛的（此前缺文案，只显示原始 key，家长看不懂） */}
        <Text style={styles.intro}>{t('record.intro')}</Text>

        {!isWide && <View style={styles.raccoWrap}>
          <Racco
            state={guide.line && !recording ? guide.state : raccoState}
            size={120}
            showSpeechBubble={recording || !!guide.line}
            speechText={recording ? t('record.racco') : guide.line}
            gesture={guide.gesture}
            anim={recording ? 'listen' : guide.anim}
            animPlaying={recording || guide.animPlaying}
          />
        </View>}

        {/* 录音中：波形 + 计时 */}
        {step === 'record' && (
          <View style={styles.centerCol}>
            <View style={styles.wave}>
              {[0, 1, 2, 3, 4].map((i) => (
                <View
                  key={i}
                  style={[
                    styles.waveBar,
                    recording && { height: 16 + ((i * 13 + duration * 7) % 40) },
                  ]}
                />
              ))}
            </View>
            <Text style={styles.timer}>{fmt(duration)}</Text>
          </View>
        )}

        {/* 转文字中 */}
        {step === 'process' && (
          <View style={styles.centerCol}>
            <ActivityIndicator size="large" color={COLORS.orange} />
            <Text style={styles.hint}>{t('record.processing')}</Text>
          </View>
        )}

        {/* 编辑 / 保存 */}
        {step === 'edit' && (
          <View style={styles.editBox}>
            <Text style={styles.label}>{t('record.transcriptHint')}</Text>
            <TextInput
              style={styles.transcript}
              value={transcript}
              onChangeText={setTranscript}
              multiline
              placeholder={t('record.noTranscript')}
              placeholderTextColor="#bbb"
            />
            <Text style={styles.label}>{t('record.titlePlaceholder')}</Text>
            <TextInput
              style={styles.titleInput}
              value={title}
              onChangeText={setTitle}
              placeholder={t('record.titlePlaceholder')}
              placeholderTextColor="#bbb"
              maxLength={30}
            />
          </View>
        )}

        {/* 操作按钮 */}
        <View style={styles.actions}>
          {!recording && step === 'record' && (
            <TouchableOpacity style={styles.bigBtn} onPress={startRecording}>
              <ClayIcon name="mic" size={62} />
              <Text style={styles.btnLabel}>{t('record.start')}</Text>
            </TouchableOpacity>
          )}
          {recording && (
            <TouchableOpacity style={[styles.bigBtn, styles.stopBtn]} onPress={stopRecording}>
              <Text style={styles.bigBtnText}>⏹️</Text>
              <Text style={styles.btnLabel}>{t('record.stop')}</Text>
            </TouchableOpacity>
          )}
          {step === 'edit' && (
            <TouchableOpacity
              style={[styles.saveBtn, saving && { opacity: 0.6 }]}
              onPress={handleSave}
              disabled={saving}
            >
              <Text style={styles.saveBtnText}>
                {saving ? t('record.saving') : t('record.save')}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* 历史录音目录：每次录音的标题 / 日期 / 时长一览，可试听、可删除 */}
        <View style={styles.dirSection}>
          <View style={styles.dirHeader}>
            <Text style={styles.dirTitle}>{language === 'en' ? '📁 Recording list' : '📁 历史录音目录'}</Text>
            <Text style={styles.dirSummary}>
              {recordings.length === 0
                ? (language === 'en' ? 'No recordings yet' : '还没有录音')
                : (language === 'en'
                    ? `${recordings.length} clip(s) · total ${fmt(totalSec)}`
                    : t('record.count')
                  .replace('{n}', String(recordings.length))
                  .replace('{t}', fmt(totalSec)))}
            </Text>
          </View>

          {recordings.length === 0 ? (
            <Text style={styles.dirEmpty}>
              {language === 'en'
                ? 'Record a story above — it will show up here.'
                : '在上面录一个故事，录完就会出现在这里～'}
            </Text>
          ) : (
            recordings.map((story, i) => (
              <View key={story.id} style={styles.dirRow}>
                <Text style={styles.dirIndex}>{i + 1}</Text>
                <View style={styles.dirInfo}>
                  <Text style={styles.dirName} numberOfLines={1}>{story.title}</Text>
                  <Text style={styles.dirMeta}>
                    {formatDate(story.createdAt)} · {story.duration ? fmt(story.duration) : '—'}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.dirIconBtn}
                  onPress={() => togglePreview(story)}
                  disabled={!story.audioUri}
                >
                  <Text style={styles.dirIcon}>{previewId === story.id ? '⏸' : '▶'}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.dirIconBtn} onPress={() => confirmDelete(story)}>
                  <Text style={styles.dirIcon}>🗑</Text>
                </TouchableOpacity>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </CartoonScreen>
    {isWide && (
      <SceneRaccoLayer
        text={recording ? t('record.racco') : guide.line}
        onPress={() => guide.say('e1')}
      />
    )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    padding: 20,
    paddingBottom: 40,
    alignItems: 'center',
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
  },
  // iPad landscape: content column on the right, static scene on the left (recording studio)
  contentWide: {
    width: '52%',
    maxWidth: 560,
    alignSelf: 'flex-end',
    marginRight: 18,
    paddingTop: 10,
    paddingBottom: 36,
  },
  // 免费版录音创作锁屏：整页拦截，引导去订阅
  lockedWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    minHeight: 360,
  },
  // Keep the card in the right column in landscape so the baked-in raccoon
  // on the left stays visible, matching the layout of the other five pages.
  lockedWrapWide: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: 18,
    paddingVertical: 10,
  },
  // Frosted card so the paywall text stays legible above the baked-in scene.
  lockedCard: {
    width: '100%',
    maxWidth: 520,
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 26,
    borderRadius: 28,
    backgroundColor: 'rgba(255,252,247,0.88)',
  },
  lockedCardWide: {
    width: '52%',
    maxWidth: 560,
  },
  lockedStar: { marginTop: 8 },
  lockedTitle: { fontSize: 20, fontWeight: 'bold', color: COLORS.text, marginTop: 12, textAlign: 'center' },
  lockedMsg: {
    fontSize: 14,
    lineHeight: 22,
    color: '#7A6A5F',
    textAlign: 'center',
    marginTop: 12,
    marginBottom: 24,
    paddingHorizontal: 8,
  },
  lockedBtn: {
    backgroundColor: COLORS.purple,
    borderRadius: 26,
    paddingVertical: 14,
    paddingHorizontal: 40,
  },
  lockedBtnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  title: { fontSize: 22, fontWeight: 'bold', color: COLORS.text, marginTop: 8, marginBottom: 8 },
  intro: {
    fontSize: 13,
    lineHeight: 20,
    color: '#7A6A5F',
    textAlign: 'center',
    paddingHorizontal: 8,
    marginBottom: 6,
  },
  raccoWrap: { marginVertical: 12 },
  centerCol: { alignItems: 'center', marginVertical: 18 },
  wave: { flexDirection: 'row', alignItems: 'center', height: 56 },
  waveBar: { width: 8, height: 10, borderRadius: 4, marginHorizontal: 5, backgroundColor: COLORS.orange },
  timer: { fontSize: 26, fontWeight: '600', color: COLORS.orange, marginTop: 10 },
  hint: { fontSize: 15, color: '#A8988A', marginTop: 14 },
  editBox: { width: '100%' },
  label: { fontSize: 14, color: '#7A6A5D', marginTop: 14, marginBottom: 6, alignSelf: 'flex-start' },
  transcript: {
    width: '100%', minHeight: 120, backgroundColor: '#fff', borderRadius: 18,
    padding: 12, fontSize: 15, color: COLORS.text, textAlignVertical: 'top',
  },
  titleInput: {
    width: '100%', backgroundColor: '#fff', borderRadius: 18, paddingHorizontal: 12,
    paddingVertical: 10, fontSize: 15, color: COLORS.text,
  },
  actions: { alignItems: 'center', marginTop: 20 },
  bigBtn: {
    alignItems: 'center', padding: 14, backgroundColor: '#FFF0ED',
    borderRadius: 26, minWidth: 120,
  },
  stopBtn: { backgroundColor: '#FFD9D4' },
  bigBtnText: { fontSize: 44 },
  btnLabel: { fontSize: 14, color: '#7A6A5D', marginTop: 4 },
  saveBtn: {
    backgroundColor: COLORS.orange, borderRadius: 26, paddingVertical: 14,
    paddingHorizontal: 40, alignItems: 'center', marginTop: 8,
  },
  saveBtnText: { color: '#fff', fontSize: 16, fontWeight: '600' },

  // 历史录音目录
  dirSection: { width: '100%', marginTop: 32 },
  dirHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  dirTitle: { fontSize: 16, fontWeight: '700', color: COLORS.text },
  dirSummary: { fontSize: 12, color: '#7A6A5D' },
  dirRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 18,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 8,
    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
    elevation: 1,
  },
  dirIndex: { width: 22, fontSize: 13, color: '#B0A395', fontWeight: '700' },
  dirInfo: { flex: 1, marginRight: 8 },
  dirName: { fontSize: 15, fontWeight: '600', color: COLORS.text },
  dirMeta: { fontSize: 12, color: '#A8988A', marginTop: 2 },
  dirIconBtn: {
    width: 34, height: 34, borderRadius: 22, backgroundColor: '#FFF0ED',
    alignItems: 'center', justifyContent: 'center', marginLeft: 6,
  },
  dirIcon: { fontSize: 15 },
  dirEmpty: { fontSize: 13, color: '#AAA', textAlign: 'center', paddingVertical: 20 },
});
