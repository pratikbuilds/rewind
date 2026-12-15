'use no memo'
import { FlexWidget, TextWidget } from 'react-native-android-widget'
import type { WhaleSnapshot } from '../data/widget-watch'
import { Card, Empty, Footer, ink, mint, mute, TokenIcon, updated, type WidgetProps } from './parts'

// The newest swap among the wallets being watched.
export function WhaleWidget({ snapshot }: WidgetProps<WhaleSnapshot>) {
  if (!snapshot?.move)
    return (
      <Empty
        text={
          snapshot?.empty === 'swaps'
            ? 'No swaps from your watched wallets in the past 30 days.'
            : snapshot
              ? 'Watch a wallet in Rewind to see its latest swap here.'
              : 'Open Rewind to load this widget.'
        }
      />
    )
  const { address, event, wallet, time, gave, got } = snapshot.move
  const side = (key: string, item: typeof gave, sign: string, color: `#${string}`) => (
    <FlexWidget key={key} style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent' }}>
      <TokenIcon token={item} size={30} />
      <FlexWidget style={{ flex: 1 }}>
        <TextWidget text={`  ${item.symbol}`} maxLines={1} truncate="END" style={{ fontSize: 18, color: ink }} />
      </FlexWidget>
      <TextWidget text={sign + item.amount} maxLines={1} style={{ fontSize: 18, fontWeight: '700', color }} />
    </FlexWidget>
  )
  return (
    <Card link={`wallet=${address}&event=${encodeURIComponent(event)}`}>
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent' }}>
        <FlexWidget style={{ flex: 1 }}>
          <TextWidget
            text={`${wallet} swapped`}
            maxLines={1}
            truncate="END"
            style={{ fontSize: 15, fontWeight: '700', color: ink }}
          />
        </FlexWidget>
        <TextWidget text={updated(time)} maxLines={1} style={{ fontSize: 13, color: mute }} />
      </FlexWidget>
      <FlexWidget style={{ flexDirection: 'column', flexGap: 8, width: 'match_parent' }}>
        {[side('gave', gave, '−', ink), side('got', got, '+', mint)]}
      </FlexWidget>
      <Footer note="Checked" time={snapshot.updatedAt} />
    </Card>
  )
}
