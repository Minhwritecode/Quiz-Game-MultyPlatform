import { Platform } from 'react-native';
import { render } from '@testing-library/react-native';
import { getDecorativeSvgProps } from '@/shared/svgProps';
import { BookSpine, NotebookArt } from './NotebookArt';
import { Meteor } from './Meteor';

describe('SVG decorative props on Web & Native', () => {
  const originalOs = Platform.OS;

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  test('omits accessible on web so WebShape.js does not pass accessible={false} to DOM svg', () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const props = getDecorativeSvgProps();
    expect(props).toEqual({ 'aria-hidden': true });
    expect('accessible' in props).toBe(false);
  });

  test('sets accessible={false} on native platforms', () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    expect(getDecorativeSvgProps()).toEqual({ accessible: false, 'aria-hidden': true });
  });

  test('NotebookArt, BookSpine, and Meteor render cleanly on web without accessible prop', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const art = await render(<NotebookArt size={160} />);
      expect(art.toJSON()).not.toBeNull();
      expect(JSON.stringify(art.toJSON())).not.toContain('"accessible"');

      const emptyArt = await render(<NotebookArt size={0} />);
      expect(emptyArt.toJSON()).toBeNull();

      const invalidArt = await render(<NotebookArt size={Number.NaN} />);
      expect(invalidArt.toJSON()).toBeNull();

      const spine = await render(<BookSpine subject="Giải tích" />);
      expect(spine.toJSON()).not.toBeNull();
      expect(JSON.stringify(spine.toJSON())).not.toContain('"accessible"');

      const meteor = await render(<Meteor color="#F4B74D" lane={1} paused />);
      expect(meteor.toJSON()).not.toBeNull();
      expect(JSON.stringify(meteor.toJSON())).not.toContain('"accessible"');

      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});
