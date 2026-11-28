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
 * Downward nudge for the baked-in raccoon on compact landscape phones.
 * Cover fits the 3:2 scene by width and crops both top and bottom; a small
 * downward shift reveals the ears without cutting off the feet or stool legs.
 * Keep this modest (~20px on a 430pt-tall screen) - a larger value pushes the
 * feet under the tab bar. iPad is exempt in CartoonScreen because cover barely
 * crops there and any shift would expose a seam.
 * Negative value = downward (CartoonScreen negates it inside translateY).
 */
export const SCENE_SHIFT_Y = -0.05;

/** Home scene image (static raccoon baked in; do not stack an animated Racco) */
export const HOME_SCENE = SCENE_BACKGROUNDS.home;
