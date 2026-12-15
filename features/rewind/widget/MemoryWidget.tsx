'use no memo'
import { Card, Empty, Figure, Footer, mint, orange, type WidgetProps } from './parts'

// One past buy a day, and how the token's price has moved since. Percentages
// only: a home screen is easy to read over a shoulder.
export function MemoryWidget({ snapshot }: WidgetProps) {
  if (!snapshot) return <Empty text="Open Rewind to choose a wallet." />
  const { memory, wallet, who, sample, updatedAt } = snapshot
  if (!memory) return <Empty text="No buys to look back on yet." />
  return (
    <Card link={`event=${encodeURIComponent(memory.id)}`}>
      <Figure
        token={memory.token}
        title={`${who} bought ${memory.token.symbol}`}
        aside={memory.ago}
        value={memory.result}
        color={memory.up ? mint : orange}
        caption={'since then'}
      />
      <Footer note={sample ? 'Sample' : wallet} time={updatedAt} />
    </Card>
  )
}
