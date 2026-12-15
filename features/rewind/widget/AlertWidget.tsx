'use no memo'
import { FlexWidget } from 'react-native-android-widget'
import type { AlertSnapshot } from '../data/widget-watch'
import { Card, Empty, Figure, Footer, ink, lav, line, mint, type WidgetProps } from './parts'

// The alert nearest its target, and how far there is to go.
export function AlertWidget({ snapshot, width }: WidgetProps<AlertSnapshot>) {
  if (!snapshot) return <Empty text="Open Rewind to load this widget." />
  const { closest, updatedAt } = snapshot
  if (!closest) return <Empty text="No alerts waiting. Set one in Rewind and it shows up here." />
  const { mint: address, token, away, title, now, progress } = closest
  const track = Math.floor(width - 32)
  return (
    <Card link={`alert=${address}`}>
      <Figure
        token={token}
        title={title}
        aside={`Now ${now}`}
        value={away ?? 'Hit'}
        color={away ? ink : mint}
        caption={away ? 'from your alert' : 'your level'}
      />
      {progress !== undefined && (
        <FlexWidget style={{ width: track, height: 4, borderRadius: 2, backgroundColor: line }}>
          <FlexWidget
            style={{
              width: Math.max(4, Math.round(track * progress)),
              height: 4,
              borderRadius: 2,
              backgroundColor: lav,
            }}
          />
        </FlexWidget>
      )}
      <Footer note="Checked" time={updatedAt} />
    </Card>
  )
}
