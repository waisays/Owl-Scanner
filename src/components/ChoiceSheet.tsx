// ChoiceSheet.tsx - Bottom sheet with a title and a list of options. Replaces Alert
// menus where Android's three-button limit is too small (folder pickers, page and
// document actions). Tapping the backdrop or the cancel button closes it.
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { colors, radii, spacing, makeStyles } from '../theme';
import { AppText } from './AppText';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { ListItem } from './ListItem';
import { selectionFeedback } from '../services/haptics';

export type Choice<K extends string> = {
  key: K;
  label: string;
  icon: IconName;
  subtitle?: string;
  destructive?: boolean;
  /** Marks the currently selected option with a check mark. */
  selected?: boolean;
};

type Props<K extends string> = {
  visible: boolean;
  title: string;
  choices: Choice<K>[];
  onSelect: (key: K) => void;
  onClose: () => void;
};

export function ChoiceSheet<K extends string>({ visible, title, choices, onSelect, onClose }: Props<K>) {
  const styles = useStyles();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
        />
        <View style={[styles.sheet, { paddingBottom: spacing.lg + insets.bottom }]}>
          <View style={styles.handle} />
          <AppText variant="heading" numberOfLines={2}>
            {title}
          </AppText>
          <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
            {choices.map((choice, i) => (
              <View key={choice.key}>
                {/* A thin line separates destructive actions from the rest. */}
                {choice.destructive && i > 0 && !choices[i - 1].destructive ? <View style={styles.divider} /> : null}
              <ListItem
                icon={choice.icon}
                iconColor={choice.destructive ? 'danger' : 'accent'}
                title={choice.label}
                subtitle={choice.subtitle}
                trailing={
                  choice.selected ? <Icon name="check" size={20} color={colors.secondary} /> : undefined
                }
                onPress={() => {
                  selectionFeedback();
                  onClose();
                  onSelect(choice.key);
                }}
              />
              </View>
            ))}
          </ScrollView>
          <Button title={t('common.cancel')} variant="ghost" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles(() => ({
  root: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    gap: spacing.md,
    maxHeight: '80%',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: radii.pill,
    backgroundColor: colors.border,
  },
  list: { flexGrow: 0 },
  listContent: { gap: spacing.xxs },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: spacing.sm },
}));
