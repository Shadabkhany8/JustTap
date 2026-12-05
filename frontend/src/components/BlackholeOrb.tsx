import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { JobStatus } from '../types/media';

interface BlackholeOrbProps {
  status: JobStatus | 'IDLE' | 'INSPECTING';
  onPress: () => void;
  onLongPress?: () => void;
}

export const BlackholeOrb: React.FC<BlackholeOrbProps> = ({
  status,
  onPress,
  onLongPress,
}) => {
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const pressScale = useRef(new Animated.Value(1)).current;

  const isBusy =
    status === 'INSPECTING' ||
    status === 'QUEUED' ||
    status === 'FETCHING_INFO' ||
    status === 'DOWNLOADING' ||
    status === 'SPLITTING';

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: isBusy ? 1.03 : 1.015,
          duration: isBusy ? 850 : 2400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: isBusy ? 850 : 2400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [isBusy, pulseAnim]);

  const handlePressIn = () => {
    Animated.spring(pressScale, {
      toValue: 0.94,
      useNativeDriver: true,
      speed: 40,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(pressScale, {
      toValue: 1,
      useNativeDriver: true,
      speed: 30,
    }).start();
  };

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={styles.wrapper}
    >
      <Animated.View
        style={[
          styles.rimGradientWrap,
          { transform: [{ scale: Animated.multiply(pulseAnim, pressScale) }] },
        ]}
      >
        <LinearGradient
          colors={['#D4D4D8', '#8A8A8E', '#3F3F44', '#71717A']}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={styles.rimBorder}
        >
          <LinearGradient
            colors={['#2C2C2E', '#1D1D1F', '#141416', '#0E0E10']}
            locations={[0, 0.35, 0.72, 1]}
            start={{ x: 0.48, y: 0.42 }}
            end={{ x: 0.95, y: 0.95 }}
            style={styles.sphereInner}
          />
        </LinearGradient>
      </Animated.View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    width: 224,
    height: 224,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  rimGradientWrap: {
    width: 204,
    height: 204,
    borderRadius: 102,
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
    elevation: 10,
  },
  rimBorder: {
    flex: 1,
    borderRadius: 102,
    padding: 2.2,
  },
  sphereInner: {
    flex: 1,
    borderRadius: 100,
  },
});
