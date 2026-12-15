'use no memo'
import { FlexWidget, TextWidget } from 'react-native-android-widget'
import type { WidgetSale, WidgetSnapshot } from '../data/widget'
import { ink, mint, mute, orange, panel, TokenIcon } from './parts'

// One fact per tile, read top to bottom as one tight group.
// Tiles sit side by side so a number is never far from what it measures.
const tile = {
  flex: 1,
  height: 'match_parent',
  flexDirection: 'column',
  justifyContent: 'center',
  flexGap: 5,
  backgroundColor: panel,
  borderRadius: 16,
  paddingHorizontal: 12,
  paddingVertical: 10,
} as const

function SaleTile({ label, sale }: { label: string; sale: WidgetSale }) {
  return (
    <FlexWidget style={tile}>
      <TextWidget text={label} style={{ fontSize: 11, color: mute }} />
      <TextWidget text={sale.gain} style={{ fontSize: 20, fontWeight: '700', color: sale.up ? mint : orange }} />
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent' }}>
        <TokenIcon token={sale.token} size={16} />
        <FlexWidget style={{ flex: 1 }}>
          <TextWidget text={` ${sale.token.symbol}`} maxLines={1} truncate="END" style={{ fontSize: 12, color: ink }} />
        </FlexWidget>
      </FlexWidget>
    </FlexWidget>
  )
}

function Holding({ item }: { item: WidgetSnapshot['top'][number] }) {
  return (
    <FlexWidget style={tile}>
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent' }}>
        <TokenIcon token={item} size={22} />
        <FlexWidget style={{ flex: 1 }}>
          <TextWidget text={`  ${item.symbol}`} maxLines={1} truncate="END" style={{ fontSize: 14, color: ink }} />
        </FlexWidget>
      </FlexWidget>
      <TextWidget text={item.value} maxLines={1} style={{ fontSize: 21, fontWeight: '700', color: ink }} />
      <TextWidget text={`${item.share} of holdings`} maxLines={1} style={{ fontSize: 11, color: mute }} />
    </FlexWidget>
  )
}

export function RewindWidget({ snapshot }: { snapshot: WidgetSnapshot | null }) {
  const sales = snapshot && (snapshot.best || snapshot.worst)
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: '#101012',
        borderRadius: 24,
        padding: 12,
        flexDirection: 'column',
        flexGap: 8,
      }}
    >
      {!snapshot ? (
        <TextWidget text="Open the app to choose a wallet." style={{ fontSize: 15, color: ink }} />
      ) : (
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent', paddingHorizontal: 4 }}>
          <FlexWidget style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end' }}>
            <TextWidget text={snapshot.total ?? '—'} style={{ fontSize: 24, fontWeight: '700', color: ink }} />
            {snapshot.change && (
              <TextWidget
                text={`  ${snapshot.change.text}`}
                style={{ fontSize: 12, fontWeight: '600', color: snapshot.change.up ? mint : orange }}
              />
            )}
          </FlexWidget>
          <FlexWidget style={{ flexDirection: 'column', alignItems: 'flex-end' }}>
            <TextWidget text={snapshot.sample ? 'Sample' : snapshot.wallet} style={{ fontSize: 11, color: ink }} />
            <TextWidget text="Data by CoinGecko API" style={{ fontSize: 9, color: mute }} />
          </FlexWidget>
        </FlexWidget>
      )}

      {/* Sales when there are any. Otherwise the three largest holdings. */}
      {snapshot && (
        <FlexWidget style={{ flex: 1, flexDirection: 'row', width: 'match_parent', flexGap: 8 }}>
          {sales ? (
            // An array, not a fragment: the widget library does not draw fragments.
            [
              snapshot.best && <SaleTile key="best" label="Best exit · 30 days" sale={snapshot.best} />,
              snapshot.worst && <SaleTile key="worst" label="Worst exit · 30 days" sale={snapshot.worst} />,
            ]
          ) : snapshot.top.length ? (
            snapshot.top.map((item) => <Holding key={item.symbol} item={item} />)
          ) : (
            <TextWidget text="Nothing held right now." style={{ fontSize: 12, color: mute }} />
          )}
        </FlexWidget>
      )}

      {snapshot && sales && snapshot.top.length > 0 && (
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent', paddingHorizontal: 4 }}>
          {snapshot.top.map((item) => (
            <FlexWidget key={item.symbol} style={{ flexDirection: 'row', alignItems: 'center', marginRight: 14 }}>
              <TokenIcon token={item} size={16} />
              <TextWidget text={` ${item.symbol}`} maxLines={1} style={{ fontSize: 12, color: ink }} />
              <TextWidget text={` ${item.share}`} style={{ fontSize: 12, color: mute }} />
            </FlexWidget>
          ))}
        </FlexWidget>
      )}
    </FlexWidget>
  )
}
