import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Colors } from '../theme';

/** Hexagonal dot-cluster icon shown above VIDEOS on the Blackhole home screen */
export const VideosHexDotsIcon: React.FC<{ color?: string }> = ({
  color = Colors.gold,
}) => {
  const rows = [3, 4, 5, 4, 3];
  return (
    <View style={styles.hexWrap}>
      {rows.map((count, rIdx) => (
        <View key={rIdx} style={styles.hexRow}>
          {Array.from({ length: count }).map((_, cIdx) => (
            <View
              key={cIdx}
              style={[styles.hexDot, { backgroundColor: color }]}
            />
          ))}
        </View>
      ))}
    </View>
  );
};

/** 2x2 hollow rings icon shown on the right of each row in VIDEOS */
export const FourRingsIcon: React.FC<{ color?: string }> = ({
  color = Colors.goldMuted,
}) => (
  <View style={styles.ringsWrap}>
    <View style={styles.ringsRow}>
      <View style={[styles.ring, { borderColor: color }]} />
      <View style={[styles.ring, { borderColor: color }]} />
    </View>
    <View style={styles.ringsRow}>
      <View style={[styles.ring, { borderColor: color }]} />
      <View style={[styles.ring, { borderColor: color }]} />
    </View>
  </View>
);

const styles = StyleSheet.create({
  hexWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2.5,
  },
  hexRow: {
    flexDirection: 'row',
    gap: 3,
  },
  hexDot: {
    width: 3.5,
    height: 3.5,
    borderRadius: 2,
  },
  ringsWrap: {
    gap: 3,
    padding: 4,
  },
  ringsRow: {
    flexDirection: 'row',
    gap: 3,
  },
  ring: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    borderWidth: 1.5,
  },
});
