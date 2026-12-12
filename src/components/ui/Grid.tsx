// Grid.tsx - Lays children out in equal columns (default 2) with even gaps. An odd last
// item keeps its column width thanks to an empty filler cell.
import { Children, type ReactNode } from 'react';
import { View } from 'react-native';
import { makeStyles, spacing } from '../../theme';

type Props = { children: ReactNode; columns?: number; gap?: number };

export function Grid({ children, columns = 2, gap = spacing.lg }: Props) {
  const styles = useStyles();
  const items = Children.toArray(children);
  const rows: ReactNode[][] = [];
  for (let i = 0; i < items.length; i += columns) rows.push(items.slice(i, i + columns));
  return (
    <View style={{ gap }}>
      {rows.map((row, r) => (
        <View key={r} style={[styles.row, { gap }]}>
          {row.map((item, c) => (
            <View key={c} style={styles.cell}>
              {item}
            </View>
          ))}
          {Array.from({ length: columns - row.length }, (_, f) => (
            <View key={`filler-${f}`} style={styles.cell} />
          ))}
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  row: { flexDirection: 'row' },
  cell: { flex: 1 },
}));
