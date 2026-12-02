import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import { SymbolView, type SymbolWeight } from 'expo-symbols';
import type { ColorValue, StyleProp, ViewStyle } from 'react-native';

/**
 * Semantic icon set. iOS renders SF Symbols natively (they scale with the
 * system font and pick up weight); the web preview falls back to the
 * equivalent Material Symbol.
 */
const ICONS = {
  home: { ios: 'house', web: 'home' },
  homeFill: { ios: 'house.fill', web: 'home' },
  search: { ios: 'magnifyingglass', web: 'search' },
  library: { ios: 'square.stack', web: 'library_music' },
  libraryFill: { ios: 'square.stack.fill', web: 'library_music' },
  settings: { ios: 'gearshape', web: 'settings' },
  settingsFill: { ios: 'gearshape.fill', web: 'settings' },
  play: { ios: 'play.fill', web: 'play_arrow' },
  pause: { ios: 'pause.fill', web: 'pause' },
  heart: { ios: 'heart', web: 'favorite' },
  heartFill: { ios: 'heart.fill', web: 'favorite' },
  plus: { ios: 'plus', web: 'add' },
  plusCircle: { ios: 'plus.circle.fill', web: 'add_circle' },
  more: { ios: 'ellipsis', web: 'more_horiz' },
  share: { ios: 'square.and.arrow.up', web: 'ios_share' },
  copy: { ios: 'doc.on.doc', web: 'content_copy' },
  close: { ios: 'xmark', web: 'close' },
  chevronDown: { ios: 'chevron.down', web: 'keyboard_arrow_down' },
  chevronRight: { ios: 'chevron.right', web: 'chevron_right' },
  back5: { ios: 'gobackward.5', web: 'replay_5' },
  forward5: { ios: 'goforward.5', web: 'forward_5' },
  minus: { ios: 'minus', web: 'remove' },
  person: { ios: 'person.crop.circle', web: 'account_circle' },
  personFill: { ios: 'person.crop.circle.fill', web: 'account_circle' },
  refresh: { ios: 'arrow.clockwise', web: 'refresh' },
  cloudOk: { ios: 'checkmark.icloud', web: 'cloud_done' },
  cloudError: { ios: 'exclamationmark.icloud', web: 'cloud_off' },
  cloudOff: { ios: 'icloud.slash', web: 'cloud_off' },
  cloud: { ios: 'icloud', web: 'cloud' },
  sync: { ios: 'arrow.triangle.2.circlepath', web: 'sync' },
  history: { ios: 'clock.arrow.circlepath', web: 'history' },
  note: { ios: 'music.note', web: 'music_note' },
  notes: { ios: 'music.quarternote.3', web: 'queue_music' },
  playlist: { ios: 'music.note.list', web: 'queue_music' },
  waveform: { ios: 'waveform', web: 'graphic_eq' },
  mic: { ios: 'music.mic', web: 'mic' },
  trash: { ios: 'trash', web: 'delete' },
  pencil: { ios: 'pencil', web: 'edit' },
  up: { ios: 'arrow.up', web: 'arrow_upward' },
  down: { ios: 'arrow.down', web: 'arrow_downward' },
  reorder: { ios: 'arrow.up.arrow.down', web: 'swap_vert' },
  textSize: { ios: 'textformat.size', web: 'format_size' },
  globe: { ios: 'globe', web: 'public' },
  info: { ios: 'info.circle', web: 'info' },
  importFile: { ios: 'square.and.arrow.down', web: 'upload_file' },
  check: { ios: 'checkmark', web: 'check' },
  signOut: { ios: 'rectangle.portrait.and.arrow.right', web: 'logout' },
  quote: { ios: 'text.quote', web: 'format_quote' },
  speaker: { ios: 'speaker.wave.2.fill', web: 'volume_up' },
  server: { ios: 'server.rack', web: 'dns' },
  personAdd: { ios: 'person.badge.plus', web: 'person_add' },
  tap: { ios: 'hand.tap', web: 'touch_app' },
  chart: { ios: 'chart.line.uptrend.xyaxis', web: 'trending_up' },
  timer: { ios: 'timer', web: 'timer' },
  list: { ios: 'list.number', web: 'format_list_numbered' },
} satisfies Record<string, { ios: SFSymbol; web: AndroidSymbol }>;

export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  size = 22,
  color,
  weight = 'regular',
  style,
}: {
  name: IconName;
  size?: number;
  color: ColorValue;
  weight?: SymbolWeight;
  style?: StyleProp<ViewStyle>;
}) {
  const icon = ICONS[name];
  return (
    <SymbolView
      name={{ ios: icon.ios, android: icon.web, web: icon.web }}
      size={size}
      tintColor={color}
      weight={weight}
      type="monochrome"
      resizeMode="scaleAspectFit"
      style={style}
    />
  );
}
