import { Platform } from 'react-native';

export type DecorativeSvgProps = {
  accessible?: false;
  'aria-hidden': true;
};

/**
 * Platform-safe props for decorative `react-native-svg` elements.
 * On Web, `react-native-svg`'s `WebShape.js` (`prepare()`) forwards unknown props
 * directly to DOM `<svg>`, so `accessible={false}` triggers React's
 * "Received false for a non-boolean attribute accessible" error/warning.
 */
export function getDecorativeSvgProps(): DecorativeSvgProps {
  return Platform.OS === 'web'
    ? { 'aria-hidden': true }
    : { accessible: false, 'aria-hidden': true };
}
