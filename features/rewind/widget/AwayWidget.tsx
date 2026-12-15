'use no memo'
import { Card, Empty, Figure, Footer, lav, type WidgetProps } from './parts'

// A token that kept climbing after it was sold. A different one each day.
export function AwayWidget({ snapshot }: WidgetProps) {
  if (!snapshot) return <Empty text="Open Rewind to choose a wallet." />
  const { away, wallet, who, sample, updatedAt } = snapshot
  if (!away) return <Empty text="Nothing got away. Clean exits." />
  return (
    <Card link={`event=${encodeURIComponent(away.id)}`}>
      <Figure
        token={away.token}
        title={`${who} sold ${away.token.symbol}`}
        aside={away.ago}
        value={away.result}
        color={lav}
        caption={who === 'You' ? 'since you let it go' : 'since letting it go'}
      />
      <Footer note={sample ? 'Sample' : wallet} time={updatedAt} />
    </Card>
  )
}
