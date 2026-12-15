'use no memo'
import type { ComponentType } from 'react'
import { getWidgetInfo, requestWidgetUpdate, type WidgetTaskHandlerProps } from 'react-native-android-widget'
import { readWidgetSnapshot, recentWidgetSnapshot, savedWidgetSnapshot } from '../data/widget'
import { readAlert, readWhale, savedAlert, savedWhale } from '../data/widget-watch'
import { AlertWidget } from './AlertWidget'
import { AwayWidget } from './AwayWidget'
import { MemoryWidget } from './MemoryWidget'
import { MonthWidget } from './MonthWidget'
import type { WidgetProps } from './parts'
import { RewindWidget } from './RewindWidget'
import { VinylWidget } from './VinylWidget'
import { WhaleWidget } from './WhaleWidget'

// Where a widget's reading comes from: the one kept on the device, a fresh
// one, or for previews, one that is fresh enough.
interface Source<T> {
  saved: () => Promise<T | null>
  fresh: () => Promise<T | null>
  recent: () => Promise<T | null>
}
const wallet = { saved: savedWidgetSnapshot, fresh: readWidgetSnapshot, recent: recentWidgetSnapshot }
const whale = { saved: savedWhale, fresh: readWhale, recent: readWhale }
const alert = { saved: savedAlert, fresh: readAlert, recent: readAlert }

type Size = { width: number; height: number }
interface About {
  // Matches the entry in app.json.
  name: string
  title: string
  about: string
  // The size it is previewed at, in dp. Full width unless it says otherwise.
  height: number
  width?: number
}

// Pairs a widget with its source, and hides what kind of reading passes between them.
const widget = <T,>(about: About, source: Source<T>, Widget: ComponentType<WidgetProps<T>>) => ({
  ...about,
  load: async (from: keyof Source<T>) => {
    const snapshot = await source[from]()
    return ({ width, height }: Size) => <Widget snapshot={snapshot} width={width} height={height} />
  },
})

// Every widget Rewind offers, in the order the app lists them.
export const widgets = [
  widget(
    {
      name: 'YourRecord',
      title: 'Your record',
      about: 'This month’s vinyl. It gains grooves as you trade.',
      height: 200,
      width: 200,
    },
    wallet,
    VinylWidget,
  ),
  widget(
    {
      name: 'GotAway',
      title: 'The one that got away',
      about: 'A token you sold that kept climbing. A different one each day.',
      height: 160,
    },
    wallet,
    AwayWidget,
  ),
  widget(
    {
      name: 'WhaleMove',
      title: 'Whale’s last move',
      about: 'The newest swap from the wallets you watch.',
      height: 170,
    },
    whale,
    WhaleWidget,
  ),
  widget(
    {
      name: 'ClosestAlert',
      title: 'Closest alert',
      about: 'The alert closest to going off.',
      height: 170,
    },
    alert,
    AlertWidget,
  ),
  widget(
    {
      name: 'TradeMemory',
      title: 'Trade memory',
      about: 'Something you once bought, and its price since. A different one each day.',
      height: 160,
    },
    wallet,
    MemoryWidget,
  ),
  widget(
    {
      name: 'TradingMonth',
      title: 'Trading month',
      about: 'Your month as a calendar of days you sold at a profit or a loss.',
      height: 270,
    },
    wallet,
    MonthWidget,
  ),
  widget(
    {
      name: 'Rewind',
      title: 'Holdings',
      about: 'What you hold, with your best and worst exit. Shows dollar amounts.',
      height: 190,
    },
    wallet,
    RewindWidget,
  ),
]

// Android calls this when a widget is added, resized or due an update
// (about every half hour), with or without the app open.
export async function widgetTask({ widgetAction, widgetInfo, renderWidget }: WidgetTaskHandlerProps) {
  if (widgetAction === 'WIDGET_DELETED' || widgetAction === 'WIDGET_CLICK') return
  const entry = widgets.find(({ name }) => name === widgetInfo.widgetName)
  if (!entry) return
  // Draw the last reading at once, then the fresh one.
  renderWidget((await entry.load('saved'))(widgetInfo))
  renderWidget((await entry.load('fresh'))(widgetInfo))
}

// The app redraws widgets itself when what they show changes. Only the ones
// on the home screen are read for.
export async function refreshWidgets(names = widgets.map(({ name }) => name)) {
  await Promise.all(
    widgets
      .filter(({ name }) => names.includes(name))
      .map(async ({ name, load }) => {
        if (!(await getWidgetInfo(name)).length) return
        const draw = await load('fresh')
        await requestWidgetUpdate({ widgetName: name, renderWidget: draw })
      }),
  )
}
