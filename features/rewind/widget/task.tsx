'use no memo'
import { requestWidgetUpdate, type WidgetTaskHandlerProps } from 'react-native-android-widget'
import { readWidgetSnapshot, savedWidgetSnapshot } from '../data/widget'
import { RewindWidget } from './RewindWidget'

const name = 'Rewind'

// Android calls this when the widget is added, resized or due an update
// (about every half hour), with or without the app open.
export async function widgetTask({ widgetAction, renderWidget }: WidgetTaskHandlerProps) {
  if (widgetAction === 'WIDGET_DELETED' || widgetAction === 'WIDGET_CLICK') return
  // Draw the last reading at once, then the fresh one.
  renderWidget(<RewindWidget snapshot={await savedWidgetSnapshot()} />)
  renderWidget(<RewindWidget snapshot={await readWidgetSnapshot()} />)
}

// The app redraws the widget itself when the record on screen changes.
export async function refreshWidget() {
  const snapshot = await readWidgetSnapshot()
  await requestWidgetUpdate({ widgetName: name, renderWidget: () => <RewindWidget snapshot={snapshot} /> })
}
