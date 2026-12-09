import { memo, useMemo, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { usePalette } from '@/shared/ui';
import { isStoryActive24h, type ScholarStory } from '../domain/models';
import { useCommunityStore } from '../state/useCommunityStore';

/**
 * Returns active 24h stories and unread status for any userId so avatars across
 * Feed, Profile, User Profile, Friends Discovery, and Header can display a thin,
 * silky-smooth glowing ring whenever the user has an active story.
 */
export function useUserStoryRingState(userId?: string | null, viewerId = 'guest'): {
  activeStories: ScholarStory[];
  hasActiveStory: boolean;
  hasUnseenStory: boolean;
} {
  const stories = useCommunityStore((s) => s.stories);
  return useMemo(() => {
    if (!userId || userId === 'guest' || userId === 'anonymous-member') {
      return { activeStories: [], hasActiveStory: false, hasUnseenStory: false };
    }
    const activeStories = stories
      .filter((s) => s.authorId === userId && isStoryActive24h(s))
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    if (activeStories.length === 0) {
      return { activeStories, hasActiveStory: false, hasUnseenStory: false };
    }
    const isOwn = Boolean(viewerId && viewerId !== 'guest' && userId === viewerId);
    const hasUnseenStory = isOwn
      ? true
      : activeStories.some(
          (s) => !Array.isArray(s.viewedByIds) || !s.viewedByIds.includes(viewerId)
        );
    return { activeStories, hasActiveStory: true, hasUnseenStory };
  }, [stories, userId, viewerId]);
}

/**
 * Thin, smooth luminous gradient ring around an avatar when `hasStory` is true.
 * Deliberately delicate (`ringThickness` defaults to 1.8px–2.2px) so it enhances
 * the avatar without feeling bulky.
 */
export const StoryAvatarRing = memo(function StoryAvatarRing({
  size,
  hasStory,
  seen = false,
  ringThickness,
  gapWidth,
  children,
}: {
  size: number;
  hasStory: boolean;
  seen?: boolean;
  ringThickness?: number;
  gapWidth?: number;
  children: ReactNode;
}) {
  const palette = usePalette();

  if (!hasStory) {
    return <View style={{ width: size, height: size }}>{children}</View>;
  }

  const stroke = ringThickness ?? (size >= 72 ? 2.2 : 1.8);
  const gap = gapWidth ?? (size >= 72 ? 2 : 1.5);
  const outerSize = size + (stroke + gap) * 2;
  const outerRadius = outerSize / 2;
  const innerSize = size + gap * 2;
  const innerRadius = innerSize / 2;

  const webGradientStyle: ViewStyle | undefined =
    Platform.OS === 'web'
      ? seen
        ? ({
            backgroundImage:
              'linear-gradient(135deg, rgba(148,163,184,0.65) 0%, rgba(100,116,139,0.45) 100%)',
          } as unknown as ViewStyle)
        : ({
            backgroundImage:
              'linear-gradient(135deg, #38BDF8 0%, #6366F1 38%, #A855F7 72%, #F59E0B 100%)',
            boxShadow: '0 0 8px rgba(99, 102, 241, 0.28)',
          } as unknown as ViewStyle)
      : undefined;

  return (
    <View
      style={[
        styles.outerRing,
        {
          width: outerSize,
          height: outerSize,
          borderRadius: outerRadius,
          padding: stroke,
          backgroundColor: seen ? palette.paperMuted : palette.indigo,
        },
        webGradientStyle,
      ]}
    >
      <View
        style={[
          styles.innerGap,
          {
            width: innerSize,
            height: innerSize,
            borderRadius: innerRadius,
            padding: gap,
            backgroundColor: palette.paperRaised,
          },
        ]}
      >
        <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }}>
          {children}
        </View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  outerRing: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerGap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
