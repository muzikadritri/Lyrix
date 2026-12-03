import { findActiveLine, immersive, isGapLine, karaokeProgress, karaokeTimeline, lyricSizes, motion, type LyricLine, type LyricSize } from '@lyrix/shared';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type ScrollViewInstance,
  type TextLayoutEvent,
} from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Glass } from '../components/Glass';
import { Icon } from '../components/Icon';
import { haptics } from '../lib/haptics';

type LineState = 'past' | 'active' | 'future';

interface Row {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Characters of the line's text on this row. */
  chars: number;
}

/**
 * One clipped row of the karaoke overlay: fills left→right as the line is sung.
 * `progress` is the share of the line's characters sung (word by word), so
 * the fill reaches each word on this row when that word is sung.
 */
function KaraokeRow({
  row,
  before,
  total,
  progress,
  text,
  textStyle,
  width,
}: {
  row: Row;
  before: number;
  total: number;
  progress: SharedValue<number>;
  text: string;
  textStyle: object;
  width: number;
}) {
  const style = useAnimatedStyle(() => {
    const sung = (progress.value * total - before) / Math.max(1, row.chars);
    return { width: Math.max(0, Math.min(1, sung)) * row.width };
  });
  return (
    <Animated.View style={[styles.karaokeRow, { left: row.x, top: row.y, height: row.height }, style]}>
      <Text style={[textStyle, { position: 'absolute', left: -row.x, top: -row.y, width, color: immersive.lyricActive }]}>{text}</Text>
    </Animated.View>
  );
}

function GapDots({ active, progress }: { active: boolean; progress: SharedValue<number> }) {
  const breath = useSharedValue(0);
  useEffect(() => {
    breath.value = active ? withRepeat(withTiming(1, { duration: 900 }), -1, true) : withTiming(0, { duration: 200 });
  }, [active, breath]);
  const dots = [0, 1, 2];
  return (
    <View style={styles.gap}>
      {dots.map((i) => (
        <GapDot key={i} index={i} active={active} breath={breath} progress={progress} />
      ))}
    </View>
  );
}

function GapDot({ index, active, breath, progress }: { index: number; active: boolean; breath: SharedValue<number>; progress: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const lit = active ? interpolate(progress.value, [index / 3, (index + 1) / 3], [0.35, 1], 'clamp') : 0.3;
    return {
      opacity: lit,
      transform: [{ scale: active ? 1 + breath.value * 0.18 : 0.85 }],
    };
  });
  return <Animated.View style={[styles.dot, style]} />;
}

const LyricLineView = memo(function LyricLineView({
  line,
  index,
  state,
  distance,
  size,
  karaoke,
  progress,
  onPress,
  onLayout,
}: {
  line: LyricLine;
  index: number;
  state: LineState;
  distance: number;
  size: LyricSize;
  karaoke: boolean;
  progress: SharedValue<number>;
  onPress: (index: number) => void;
  onLayout: (index: number, y: number, height: number) => void;
}) {
  const focus = useSharedValue(state === 'active' ? 1 : 0);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    focus.value = withSpring(state === 'active' ? 1 : 0, motion.spring.lyric);
  }, [state, focus]);

  const restOpacity = state === 'past' ? 0.34 : Math.max(0.22, 0.5 - Math.min(Math.abs(distance), 6) * 0.045);
  const animated = useAnimatedStyle(() => ({
    opacity: interpolate(focus.value, [0, 1], [restOpacity, 1]),
    transform: [{ scale: interpolate(focus.value, [0, 1], [0.955, 1]) }],
  }));

  const metrics = lyricSizes[size];
  const textStyle = { fontSize: metrics.size, lineHeight: metrics.lineHeight, fontWeight: '800' as const, letterSpacing: -0.5 };
  const showKaraoke = karaoke && state === 'active' && rows !== null && rows.length > 0 && width > 0;
  const total = rows ? rows.reduce((s, r) => s + r.chars, 0) : 0;
  const gap = isGapLine(line);

  return (
    <Pressable
      onPress={() => onPress(index)}
      onLayout={(e: LayoutChangeEvent) => onLayout(index, e.nativeEvent.layout.y, e.nativeEvent.layout.height)}
      accessibilityRole="button"
      accessibilityLabel={gap ? 'Instrumental break' : line.text}
      accessibilityHint="Jumps to this line"
      accessibilityState={{ selected: state === 'active' }}
      testID={`lyric-line-${index}`}
      style={styles.linePress}
    >
      <Animated.View style={[styles.line, animated]}>
        {gap ? (
          <GapDots active={state === 'active'} progress={progress} />
        ) : (
          <View onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
            <Text
              style={[textStyle, { color: showKaraoke ? 'rgba(255,255,255,0.42)' : immersive.lyricActive }]}
              onTextLayout={(e: TextLayoutEvent) =>
                setRows(e.nativeEvent.lines.map((l) => ({ x: l.x, y: l.y, width: l.width, height: l.height, chars: l.text.length })))
              }
            >
              {line.text}
            </Text>
            {showKaraoke &&
              rows!.map((row, i) => (
                <KaraokeRow
                  key={i}
                  row={row}
                  before={rows!.slice(0, i).reduce((s, r) => s + r.chars, 0)}
                  total={total}
                  progress={progress}
                  text={line.text}
                  textStyle={textStyle}
                  width={width}
                />
              ))}
          </View>
        )}
      </Animated.View>
    </Pressable>
  );
});

export interface LyricsViewProps {
  lines: LyricLine[];
  /** Current position on the lyrics timeline (ms). Called every frame. */
  getTime: () => number;
  playing: boolean;
  durationMs: number;
  size: LyricSize;
  autoScroll: boolean;
  karaoke: boolean;
  onSeekLine: (index: number) => void;
  topInset?: number;
  bottomInset?: number;
}

/**
 * Time-synced lyrics: the active line springs into focus, sung lines dim,
 * an optional karaoke fill sweeps across the active line, and the list keeps
 * the active line in view until the user scrolls by hand.
 */
export function LyricsView({ lines, getTime, playing, durationMs, size, autoScroll, karaoke, onSeekLine, topInset = 0, bottomInset = 0 }: LyricsViewProps) {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const layouts = useRef<{ y: number; height: number }[]>([]);
  const [viewport, setViewport] = useState(0);
  const [active, setActive] = useState(() => findActiveLine(lines, getTime()));
  const [following, setFollowing] = useState(true);
  const progress = useSharedValue(0);
  const activeRef = useRef(active);
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragging = useRef(false);

  // Word-by-word karaoke timing, built once per lyrics.
  const timeline = useMemo(() => karaokeTimeline(lines, durationMs), [lines, durationMs]);

  // Per-frame clock read: React only re-renders when the active line changes.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const t = getTime();
      const idx = findActiveLine(lines, t);
      if (idx !== activeRef.current) {
        activeRef.current = idx;
        setActive(idx);
      }
      progress.value = karaokeProgress(timeline, lines, idx, t, durationMs);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [lines, timeline, getTime, durationMs, progress]);

  const scrollToLine = useCallback(
    (index: number, animated = true) => {
      const target = layouts.current[Math.max(0, index)];
      if (!target || viewport === 0) return;
      const y = Math.max(0, target.y - viewport * 0.3 + target.height / 2);
      scrollRef.current?.scrollTo({ y, animated });
    },
    [viewport],
  );

  useEffect(() => {
    if (autoScroll && following && !dragging.current) scrollToLine(active);
  }, [active, autoScroll, following, scrollToLine]);

  useEffect(() => () => {
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
  }, []);

  const onLineLayout = useCallback((index: number, y: number, height: number) => {
    layouts.current[index] = { y, height };
  }, []);

  const onPressLine = useCallback(
    (index: number) => {
      haptics.selection();
      setFollowing(true);
      onSeekLine(index);
    },
    [onSeekLine],
  );

  const scheduleResume = () => {
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    resumeTimer.current = setTimeout(() => setFollowing(true), 5000);
  };

  return (
    <View style={styles.flex} onLayout={(e: LayoutChangeEvent) => setViewport(e.nativeEvent.layout.height)}>
      <ScrollView
        ref={scrollRef}
        style={styles.flex}
        contentContainerStyle={{ paddingTop: topInset + 12, paddingBottom: Math.max(bottomInset, viewport * 0.55) }}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={32}
        onScrollBeginDrag={() => {
          dragging.current = true;
          if (resumeTimer.current) clearTimeout(resumeTimer.current);
          setFollowing(false);
        }}
        onScrollEndDrag={() => {
          dragging.current = false;
          scheduleResume();
        }}
        testID="lyrics-scroll"
      >
        {lines.map((line, i) => (
          <LyricLineView
            key={`${i}-${line.time}`}
            line={line}
            index={i}
            state={i === active ? 'active' : i < active ? 'past' : 'future'}
            distance={i - active}
            size={size}
            karaoke={karaoke && Platform.OS !== 'web'}
            progress={progress}
            onPress={onPressLine}
            onLayout={onLineLayout}
          />
        ))}
      </ScrollView>
      {!following && autoScroll && (playing || active >= 0) ? (
        <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(150)} style={[styles.backToSync, { bottom: bottomInset + 14 }]}>
          <Pressable
            onPress={() => {
              haptics.tap();
              setFollowing(true);
              scrollToLine(activeRef.current);
            }}
            accessibilityRole="button"
            accessibilityLabel="Back to the current line"
            testID="back-to-sync"
          >
            <Glass radius={18} tone="dark" interactive style={styles.pill}>
              <Icon name="sync" size={14} color="#FFFFFF" weight="semibold" />
              <Text style={styles.pillText}>Back to sync</Text>
            </Glass>
          </Pressable>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  linePress: { paddingHorizontal: 24 },
  line: { paddingVertical: 9, transformOrigin: 'left center' },
  karaokeRow: { position: 'absolute', overflow: 'hidden' },
  gap: { flexDirection: 'row', gap: 9, paddingVertical: 12 },
  dot: { width: 11, height: 11, borderRadius: 6, backgroundColor: '#FFFFFF' },
  backToSync: { position: 'absolute', alignSelf: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 15, height: 36 },
  pillText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
});
