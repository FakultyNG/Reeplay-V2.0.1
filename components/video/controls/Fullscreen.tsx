import { memo } from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';
import { FullscreenIcon } from '@/assets/icons';

interface FullscreenProps {
  onToggleFullScreen: () => void;
}

export const Fullscreen = memo(
  ({
    onToggleFullScreen,
  }: FullscreenProps) => {
    return (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="View fullscreen"
        hitSlop={10}
        onPress={onToggleFullScreen}
        style={styles.extraControl}
      >
        <FullscreenIcon width={22} height={22} />
      </TouchableOpacity>
    );
  }
);

const styles = StyleSheet.create({
  extraControl: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
