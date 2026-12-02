import { Text as RNText, type TextProps } from 'react-native';
import { textStyle, useAppTheme, type TypeVariant } from '../theme';

export interface AppTextProps extends TextProps {
  variant?: TypeVariant;
  tone?: 'primary' | 'secondary' | 'tertiary' | 'accent' | 'danger' | 'onAccent';
  weight?: '400' | '500' | '600' | '700' | '800';
  align?: 'left' | 'center' | 'right';
}

/** Text in the Lyrix type ramp, coloured from the active theme. */
export function Text({ variant = 'body', tone = 'primary', weight, align, style, ...rest }: AppTextProps) {
  const { colors } = useAppTheme();
  const color = {
    primary: colors.text,
    secondary: colors.textSecondary,
    tertiary: colors.textTertiary,
    accent: colors.accent,
    danger: colors.danger,
    onAccent: colors.textOnAccent,
  }[tone];
  return (
    <RNText
      {...rest}
      style={[textStyle(variant), { color }, weight ? { fontWeight: weight } : null, align ? { textAlign: align } : null, style]}
    />
  );
}
