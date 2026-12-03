import { Platform, useWindowDimensions } from 'react-native';
import { FONT } from '@/constants/theme';
import { useLanguage } from './useLanguage';

/**
 * Heading font for kid-facing titles and buttons.
 *
 * iPad landscape (width >= 1024 and wider than tall) is the kid-facing layout,
 * so headings/buttons use a rounded font there:
 *   - English -> Fredoka (bundled TTF, no square glyphs for B/D/O/P)
 *   - Chinese -> Yuanti SC (iOS system rounded font)
 *
 * Every other case (phone landscape/portrait, iPad portrait, all parent screens)
 * stays on the standard body font, which is the most legible at small sizes.
 *
 * Body/story text never uses this hook; it always stays on the standard font.
 */
export function useHeadingFont(): string {
  const { width, height } = useWindowDimensions();
  const { language } = useLanguage();
  const isIpadLandscape = width > height && width >= 1024;
  if (!isIpadLandscape) return FONT.body;
  if (language === 'en') return 'Fredoka';
  return Platform.OS === 'ios' ? 'Yuanti SC' : FONT.body;
}

/**
 * Convenience style fragment to append after a base style in a style array.
 * Usage: style={[styles.title, headingFontStyle(headingFont)]}
 */
export function headingFontStyle(fontFamily: string) {
  return { fontFamily };
}
