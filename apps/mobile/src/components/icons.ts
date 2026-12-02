import type { AndroidSymbol, SFSymbol } from 'expo-symbols';

/**
 * Semantic icon set, one entry per meaning:
 * - `ios`: the SF Symbol rendered natively on iPhone (Icon.ios.tsx).
 * - `material`: the Material Symbol used on Android and the web preview
 *   (Icon.tsx), drawn from the Material Symbols Outlined font. `glyph` is that
 *   symbol's code point, and `fill` picks the filled font, as Material does for
 *   selected and "on" states.
 */
export interface IconSpec {
  ios: SFSymbol;
  material: AndroidSymbol;
  glyph: number;
  fill?: boolean;
}

export const ICONS = {
  home: { ios: 'house', material: 'home', glyph: 0xe88a },
  homeFill: { ios: 'house.fill', material: 'home', glyph: 0xe88a, fill: true },
  search: { ios: 'magnifyingglass', material: 'search', glyph: 0xe8b6 },
  library: { ios: 'square.stack', material: 'library_music', glyph: 0xe030 },
  libraryFill: { ios: 'square.stack.fill', material: 'library_music', glyph: 0xe030, fill: true },
  settings: { ios: 'gearshape', material: 'settings', glyph: 0xe8b8 },
  settingsFill: { ios: 'gearshape.fill', material: 'settings', glyph: 0xe8b8, fill: true },
  play: { ios: 'play.fill', material: 'play_arrow', glyph: 0xe037, fill: true },
  pause: { ios: 'pause.fill', material: 'pause', glyph: 0xe034, fill: true },
  heart: { ios: 'heart', material: 'favorite', glyph: 0xe87d },
  heartFill: { ios: 'heart.fill', material: 'favorite', glyph: 0xe87d, fill: true },
  plus: { ios: 'plus', material: 'add', glyph: 0xe145 },
  plusCircle: { ios: 'plus.circle.fill', material: 'add_circle', glyph: 0xe147, fill: true },
  more: { ios: 'ellipsis', material: 'more_vert', glyph: 0xe5d4 },
  share: { ios: 'square.and.arrow.up', material: 'share', glyph: 0xe80d },
  copy: { ios: 'doc.on.doc', material: 'content_copy', glyph: 0xe14d },
  close: { ios: 'xmark', material: 'close', glyph: 0xe5cd },
  chevronDown: { ios: 'chevron.down', material: 'keyboard_arrow_down', glyph: 0xe313 },
  chevronRight: { ios: 'chevron.right', material: 'chevron_right', glyph: 0xe5cc },
  back5: { ios: 'gobackward.5', material: 'replay_5', glyph: 0xe05b },
  forward5: { ios: 'goforward.5', material: 'forward_5', glyph: 0xe058 },
  minus: { ios: 'minus', material: 'remove', glyph: 0xe15b },
  person: { ios: 'person.crop.circle', material: 'account_circle', glyph: 0xe853 },
  personFill: { ios: 'person.crop.circle.fill', material: 'account_circle', glyph: 0xe853, fill: true },
  refresh: { ios: 'arrow.clockwise', material: 'refresh', glyph: 0xe5d5 },
  cloudOk: { ios: 'checkmark.icloud', material: 'cloud_done', glyph: 0xe2bf },
  cloudError: { ios: 'exclamationmark.icloud', material: 'cloud_alert', glyph: 0xf3cc },
  cloudOff: { ios: 'icloud.slash', material: 'cloud_off', glyph: 0xe2c1 },
  cloud: { ios: 'icloud', material: 'cloud', glyph: 0xe2bd },
  sync: { ios: 'arrow.triangle.2.circlepath', material: 'sync', glyph: 0xe627 },
  history: { ios: 'clock.arrow.circlepath', material: 'history', glyph: 0xe889 },
  note: { ios: 'music.note', material: 'music_note', glyph: 0xe405 },
  notes: { ios: 'music.quarternote.3', material: 'queue_music', glyph: 0xe03d },
  playlist: { ios: 'music.note.list', material: 'queue_music', glyph: 0xe03d },
  waveform: { ios: 'waveform', material: 'graphic_eq', glyph: 0xe1b8 },
  mic: { ios: 'music.mic', material: 'mic', glyph: 0xe029 },
  trash: { ios: 'trash', material: 'delete', glyph: 0xe872 },
  pencil: { ios: 'pencil', material: 'edit', glyph: 0xe3c9 },
  up: { ios: 'arrow.up', material: 'arrow_upward', glyph: 0xe5d8 },
  down: { ios: 'arrow.down', material: 'arrow_downward', glyph: 0xe5db },
  reorder: { ios: 'arrow.up.arrow.down', material: 'swap_vert', glyph: 0xe8d5 },
  textSize: { ios: 'textformat.size', material: 'format_size', glyph: 0xe245 },
  globe: { ios: 'globe', material: 'language', glyph: 0xe894 },
  info: { ios: 'info.circle', material: 'info', glyph: 0xe88e },
  importFile: { ios: 'square.and.arrow.down', material: 'audio_file', glyph: 0xeb82 },
  check: { ios: 'checkmark', material: 'check', glyph: 0xe5ca },
  signOut: { ios: 'rectangle.portrait.and.arrow.right', material: 'logout', glyph: 0xe9ba },
  quote: { ios: 'text.quote', material: 'lyrics', glyph: 0xec0b },
  speaker: { ios: 'speaker.wave.2.fill', material: 'volume_up', glyph: 0xe050, fill: true },
  server: { ios: 'server.rack', material: 'dns', glyph: 0xe875 },
  personAdd: { ios: 'person.badge.plus', material: 'person_add', glyph: 0xe7fe },
  tap: { ios: 'hand.tap', material: 'vibration', glyph: 0xe62d },
  chart: { ios: 'chart.line.uptrend.xyaxis', material: 'trending_up', glyph: 0xe8e5 },
  timer: { ios: 'timer', material: 'timer', glyph: 0xe425 },
  list: { ios: 'list.number', material: 'format_list_numbered', glyph: 0xe242 },
} satisfies Record<string, IconSpec>;

export type IconName = keyof typeof ICONS;
