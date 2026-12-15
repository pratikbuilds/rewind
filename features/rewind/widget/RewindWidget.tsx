'use no memo'
import { FlexWidget, ImageWidget, TextWidget } from 'react-native-android-widget'
import type { WidgetCall, WidgetSnapshot, WidgetToken } from '../data/widget'

// Android draws this outside the app, so it uses the widget library's own
// views and plain colours.
const ink = '#F7F6F2'
const mute = '#A2A1AA'
const panel = '#202023'
const line = '#29292D'
const mint = '#74ECC7'
const orange = '#F4B493'

// A token is always shown with its icon. Without one, a lettered tile.
function TokenIcon({ token, size }: { token: WidgetToken; size: number }) {
  if (token.icon?.startsWith('http'))
    return <ImageWidget image={token.icon as `http:${string}`} imageWidth={size} imageHeight={size} radius={size / 2} />
  return (
    <FlexWidget
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: line,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <TextWidget
        text={token.symbol.slice(0, 1).toUpperCase()}
        style={{ fontSize: size / 2, fontWeight: '700', color: ink }}
      />
    </FlexWidget>
  )
}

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

function Call({ label, call }: { label: string; call: WidgetCall }) {
  return (
    <FlexWidget style={tile}>
      <TextWidget text={label} style={{ fontSize: 11, color: mute }} />
      <TextWidget text={call.gain} style={{ fontSize: 20, fontWeight: '700', color: call.up ? mint : orange }} />
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent' }}>
        <TokenIcon token={call.gave} size={16} />
        <TextWidget text={` ${call.gave.symbol} → `} maxLines={1} style={{ fontSize: 12, color: ink }} />
        <TokenIcon token={call.got} size={16} />
        <FlexWidget style={{ flex: 1 }}>
          <TextWidget text={` ${call.got.symbol}`} maxLines={1} truncate="END" style={{ fontSize: 12, color: ink }} />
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
  const calls = snapshot && (snapshot.best || snapshot.worst)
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

      {/* Calls when there are any. Otherwise the three largest holdings. */}
      {snapshot && (
        <FlexWidget style={{ flex: 1, flexDirection: 'row', width: 'match_parent', flexGap: 8 }}>
          {calls ? (
            // An array, not a fragment: the widget library does not draw fragments.
            [
              snapshot.best && <Call key="best" label="Best call · 30 days" call={snapshot.best} />,
              snapshot.worst && <Call key="worst" label="Worst call · 30 days" call={snapshot.worst} />,
            ]
          ) : snapshot.top.length ? (
            snapshot.top.map((item) => <Holding key={item.symbol} item={item} />)
          ) : (
            <TextWidget text="Nothing held right now." style={{ fontSize: 12, color: mute }} />
          )}
        </FlexWidget>
      )}

      {snapshot && calls && snapshot.top.length > 0 && (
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
