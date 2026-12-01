/**
 * CartoonScreen —— 全 App 统一的卡通背景容器（需求二：柔和渐变 + 绘本氛围）
 *
 * 解决之前各页面「平涂 #FFF5E6 + 硬编色」导致的风格不统一：
 *  - SafeAreaView：仅作用于 左右+底部，顶部仍由页面自带 paddingTop 控制，
 *    避免在带刘海设备上与页面 padding 重复。
 *  - GradientBackground：柔和多色渐变 + 可选 SkyDecor（星星/月亮/云朵）。
 *  - 横屏自适应：iPad 横屏（宽 ≥ 768）时内容限宽居中、加大左右留白，
 *    避免超宽屏把卡片拉得太散。
 *
 * 用法：把页面原来的 <View style={styles.container}> / <ScrollView> 外层
 * 换成 <CartoonScreen ...>，并删掉原 container 的 backgroundColor。
 */

import React, { useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  Image,
  Animated,
  Easing,
  useWindowDimensions,
  StyleProp,
  ViewStyle,
  ImageResizeMode,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GradientBackground } from './Gradient';
import { COLORS, GRADIENTS } from '../../constants/theme';

type GradientKey = keyof typeof GRADIENTS;

interface CartoonScreenProps {
  children: React.ReactNode;
  /** 渐变预设名，默认 day（奶油→粉→天蓝） */
  gradient?: GradientKey;
  /** 叠加星空装饰（星星/月亮/云朵），儿童向 hero 页建议开启 */
  decor?: boolean;
  decorVariant?: 'day' | 'night';
  /** 横屏时是否限宽居中，默认 true */
  wide?: boolean;
  /** 限宽最大值（横屏），默认 920 */
  maxWidth?: number;
  /** 额外内容样式（如顶部留白、对齐） */
  contentStyle?: StyleProp<ViewStyle>;
  /**
   * Scene background image (3D clay scene). Replaces the gradient when provided.
   * Note: if the scene image has a baked-in static raccoon, do not stack an animated Racco.
   */
  backgroundSource?: any;
  /**
   * Compact-landscape variant of the same scene. Its bitmap is already cropped to
   * the band a phone actually shows, so cover clips nothing and the baked-in
   * raccoon keeps its head, feet and ground clearance. iPads keep the 3:2 asset.
   */
  backgroundSourcePhone?: any;
  /** Scene image resize mode, defaults to cover (fills landscape); use contain in portrait to keep the full composition */
  backgroundResizeMode?: ImageResizeMode;
  /** Fraction of screen height to shift the scene image upward (baked-in raccoon sits low in the frame) */
  backgroundShiftY?: number;
  /**
   * Slowly breathe the baked-in scene (gentle scale + drift) so the static raccoon
   * feels alive without stacking a second animated raccoon on top. No seams, no
   * color-key artifacts. Opt-in per page.
   */
  sceneBreath?: boolean;
  /**
   * Whether the content should also avoid the bottom safe area. In a tab screen
   * the navigator already subtracts the tab bar (which itself absorbs the home
   * indicator), so insetting again leaves a strip of scene between the last card
   * and the bar, and scrolling content looks cut short. Pass false on tab pages.
   */
  safeBottom?: boolean;
}

export function CartoonScreen({
  children,
  gradient = 'day',
  decor = false,
  decorVariant = 'day',
  wide = true,
  maxWidth = 920,
  contentStyle,
  backgroundSource,
  backgroundSourcePhone,
  backgroundResizeMode = 'cover',
  backgroundShiftY,
  sceneBreath = false,
  safeBottom = true,
}: CartoonScreenProps) {
  const { width, height } = useWindowDimensions();
  const isWide = width >= 768;
  // A phone in landscape shows only a ~2.5:1 band of a 3:2 scene, so it uses the
  // pre-cropped variant; iPads keep the full 3:2 composition.
  const compactLandscape = width > height && width < 1024;
  const sceneSource = compactLandscape && backgroundSourcePhone ? backgroundSourcePhone : backgroundSource;
  // Only compact landscape phones leave enough cover slack to shift the scene
  // down without exposing the container. iPad landscape fills the frame almost
  // exactly, so any shift would open a visible seam above the tab bar.
  const canShiftScene = compactLandscape && !backgroundSourcePhone;

  // Scene breathing: animate the background image transform only. Scale stays
  // >= 1 so cover never exposes a seam; the tiny drift reads as a gentle
  // "alive" motion for the baked-in raccoon.
  const breath = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!sceneBreath || !sceneSource) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breath, { toValue: 1, duration: 4200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(breath, { toValue: 0, duration: 4200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [sceneBreath, sceneSource, breath]);

  const animatedSceneStyle = sceneBreath && sceneSource ? {
    transform: [
      { scale: breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.035] }) },
      { translateY: breath.interpolate({ inputRange: [0, 1], outputRange: [0, -height * 0.008] }) },
    ],
  } : undefined;

  // Final transform stack applied to the absolutely-positioned scene image.
  const sceneTransform: any[] = [
    ...(backgroundShiftY && canShiftScene && !sceneBreath
      ? [{ translateY: -height * backgroundShiftY }]
      : []),
    ...(sceneBreath && sceneSource && animatedSceneStyle
      ? animatedSceneStyle.transform
      : []),
  ];

  const content: ViewStyle | ViewStyle[] = [
    styles.flex,
    wide && isWide && styles.wideContent,
    wide && isWide && ({ maxWidth } as ViewStyle),
    contentStyle,
  ].filter(Boolean) as ViewStyle[];

  return (
    <View style={styles.flex}>
      {/*
        The scene must bleed to the physical screen edges: a SafeAreaView pads
        left/right by ~62pt in phone landscape, which exposed a cream strip
        beside the artwork. The image is therefore a sibling of the safe area,
        sized explicitly. Absolute insets alone are not enough on Fabric — the
        image then falls back to its intrinsic bitmap size (1600x848) and shows
        the raccoon at ~2x zoom, which is the bug visible in build 136.
      */}
      {sceneSource ? (
        <Animated.Image
          source={sceneSource}
          resizeMode={backgroundResizeMode}
          style={[styles.sceneFill, { width, height }, { transform: sceneTransform }]}
        />
      ) : null}
      <SafeAreaView
        style={[styles.flex, sceneSource ? undefined : styles.safe]}
        edges={safeBottom ? ['left', 'right', 'bottom'] : ['left', 'right']}
      >
        {sceneSource ? (
          <View style={content}>{children}</View>
        ) : (
          <GradientBackground
            colors={GRADIENTS[gradient]}
            decor={decor}
            decorVariant={decorVariant}
            style={styles.flex}
          >
            <View style={content}>{children}</View>
          </GradientBackground>
        )}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // Scene image is positioned at the top-left with an explicit size (see render).
  sceneFill: { position: 'absolute', top: 0, left: 0 },
  safe: { backgroundColor: COLORS.cream },
  // iPad 横屏：内容限宽居中，避免超宽屏拉伸
  wideContent: {
    alignSelf: 'center',
    width: '100%',
  },
});
