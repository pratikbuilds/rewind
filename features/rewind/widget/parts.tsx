'use no memo'
import type { ReactNode } from 'react'
import { FlexWidget, ImageWidget, TextWidget } from 'react-native-android-widget'
import type { WidgetSnapshot, WidgetToken } from '../data/widget'

// Android draws widgets outside the app, so they use the widget library's own
// views and plain colours.
export const ink = '#F7F6F2'
export const mute = '#A2A1AA'
export const panel = '#202023'
export const line = '#29292D'
export const mint = '#74ECC7'
export const orange = '#F4B493'
export const lav = '#C9B6FF'

// A token is always shown with its icon. Without one, a lettered tile.
export function TokenIcon({ token, size }: { token: WidgetToken; size: number }) {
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

// What every widget is drawn from: the last reading, and its size in dp.
export interface WidgetProps<T = WidgetSnapshot> {
  snapshot: T | null
  width: number
  height: number
}

// Tapping a widget opens what it shows: `link` is the query the app reads,
// such as `event=...`. Without one it opens the app.
export const appLink = (link?: string) =>
  link
    ? ({ clickAction: 'OPEN_URI', clickActionData: { uri: `rewind:///?${link}` } } as const)
    : ({ clickAction: 'OPEN_APP' } as const)

// The card a widget sits on.
export function Card({ link, children }: { link?: string; children: ReactNode }) {
  return (
    <FlexWidget
      {...appLink(link)}
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: '#101012',
        borderRadius: 24,
        paddingHorizontal: 16,
        paddingVertical: 14,
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      {children}
    </FlexWidget>
  )
}

// Prices move between updates, so every widget says when it last read them.
export function updated(time: string) {
  const at = new Date(time)
  const today = at.toDateString() === new Date().toDateString()
  return at.toLocaleString('en-US', {
    ...(today ? {} : { month: 'short', day: 'numeric' }),
    hour: 'numeric',
    minute: '2-digit',
  })
}

// Whose figures these are and when they were read, then the credit for them.
export function Footer({ note, time }: { note: string; time: string }) {
  return (
    <FlexWidget style={{ flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent' }}>
      <TextWidget text={`${note} · ${updated(time)}`} maxLines={1} style={{ fontSize: 10, color: mute }} />
      <TextWidget text="Data by CoinGecko API" maxLines={1} style={{ fontSize: 10, color: mute }} />
    </FlexWidget>
  )
}

// One token and one figure: what happened, how much, and what it measures.
export function Figure({
  token,
  title,
  aside,
  value,
  color,
  caption,
}: {
  token: WidgetToken
  title: string
  aside: string
  value: string
  color: `#${string}`
  caption: string
}) {
  return (
    <FlexWidget
      style={{
        flex: 1,
        width: 'match_parent',
        flexDirection: 'column',
        justifyContent: 'space-between',
        paddingBottom: 8,
      }}
    >
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent' }}>
        <TokenIcon token={token} size={24} />
        <FlexWidget style={{ flex: 1 }}>
          <TextWidget text={`  ${title}`} maxLines={1} truncate="END" style={{ fontSize: 15, color: ink }} />
        </FlexWidget>
        <TextWidget text={aside} maxLines={1} style={{ fontSize: 13, color: mute }} />
      </FlexWidget>
      <FlexWidget style={{ flexDirection: 'column', width: 'match_parent' }}>
        <TextWidget text={value} maxLines={1} style={{ fontSize: 42, fontWeight: '700', color }} />
        <TextWidget text={caption} maxLines={1} truncate="END" style={{ fontSize: 14, color: ink }} />
      </FlexWidget>
    </FlexWidget>
  )
}

export function Empty({ text }: { text: string }) {
  return (
    <Card>
      <TextWidget text={text} style={{ fontSize: 15, color: ink }} />
    </Card>
  )
}
