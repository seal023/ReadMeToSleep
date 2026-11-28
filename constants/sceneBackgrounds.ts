/**
 * Scene background map for the six tabs (the single require table).
 * Metro only rewrites literal require(), so paths must be written out - no dynamic concat.
 * All six images are integrated scenes with the raccoon baked in; pages using a
 * scene image must not stack an animated Racco component on top.
 */
export const SCENE_BACKGROUNDS: Record<string, any> = {
  home: require('../assets/scenes/scene_home_with_racco.png'),
  create: require('../assets/scenes/scene_create_with_racco.png'),
  library: require('../assets/scenes/scene_library_with_racco.png'),
  stories: require('../assets/scenes/scene_stories_with_racco.png'),
  record: require('../assets/scenes/scene_record_with_racco.png'),
  settings: require('../assets/scenes/scene_settings_with_racco.png'),
};

/**
 * Phone landscape variants of the same six scenes.
 * A compact landscape phone only shows a ~2.5:1 band of a 3:2 scene, which used
 * to clip the baked-in raccoon (ears at the top, feet under the tab bar). These
 * assets are pre-cropped to exactly that band, with the raccoon centred and
 * clear ground under its feet, so `cover` performs no cropping at runtime.
 */
export const SCENE_PHONE: Record<string, any> = {
  home: require('../assets/scenes/scene_home_phone.png'),
  create: require('../assets/scenes/scene_create_phone.png'),
  library: require('../assets/scenes/scene_library_phone.png'),
  stories: require('../assets/scenes/scene_stories_phone.png'),
  record: require('../assets/scenes/scene_record_phone.png'),
  settings: require('../assets/scenes/scene_settings_phone.png'),
};

/**
 * Legacy vertical nudge, kept at 0.
 * Framing is now baked into the phone assets (scene_*_phone.png); a runtime
 * transform here would push the feet back under the tab bar and can expose the
 * container above. CartoonScreen ignores it on iPad and whenever a phone asset
 * is in use.
 */
export const SCENE_SHIFT_Y = 0;

/** Home scene image (static raccoon baked in; do not stack an animated Racco) */
export const HOME_SCENE = SCENE_BACKGROUNDS.home;
