import { useQuery } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { requestPinWidget, WidgetPreview } from 'react-native-android-widget'
import { queryKeys } from '../data/queries'
import { Button, colors, ui } from '../ui'
import { widgets } from '../widget/task'

function Choice({ widget, wallet }: { widget: (typeof widgets)[number]; wallet: string }) {
  const full = Math.min(400, Math.floor(useWindowDimensions().width - 42))
  const [refused, setRefused] = useState(false)
  const { name, title, about, height, width = full, load } = widget
  const { data: draw } = useQuery({
    queryKey: queryKeys.widget(wallet, name),
    queryFn: () => load('recent'),
    // Alerts and watched wallets can change between visits.
    staleTime: 0,
  })
  const render = useCallback(() => draw!({ width, height }), [draw, width, height])
  const add = () =>
    void requestPinWidget({ widgetName: name })
      .then((asked) => setRefused(!asked))
      .catch(() => setRefused(true))
  return (
    <View style={styles.choice}>
      <Text style={ui.section}>{title}</Text>
      <Text style={ui.muted}>{about}</Text>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${title} preview`}
        style={[styles.frame, { minWidth: width, minHeight: height }, widget.width !== undefined && styles.bare]}
      >
        {draw ? (
          <WidgetPreview renderWidget={render} width={width} height={height} />
        ) : (
          <ActivityIndicator color={colors.lav} />
        )}
      </View>
      <Button label="Add to home screen" kind="outline" icon="add" onPress={add} />
      {refused && (
        <Text accessibilityLiveRegion="polite" style={ui.muted}>
          Your launcher can’t add it from here. Hold an empty spot on your home screen, choose Widgets, then Rewind.
        </Text>
      )}
    </View>
  )
}

// The home-screen widgets, drawn with the record on screen.
export function WidgetsSheet({ wallet }: { wallet: string }) {
  return (
    <>
      <Text style={ui.muted}>They follow the last wallet you opened, and refresh about every half hour.</Text>
      {widgets.map((widget) => (
        <Choice key={widget.name} widget={widget} wallet={wallet} />
      ))}
    </>
  )
}

const styles = StyleSheet.create({
  choice: { gap: 8, paddingBottom: 22 },
  // The widget is as dark as the page, so it needs an edge to be seen.
  frame: {
    borderRadius: 25,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    alignSelf: 'center',
    justifyContent: 'center',
    marginVertical: 4,
  },
  // The record has no card, so there is no edge to show.
  bare: { borderWidth: 0, borderRadius: 0 },
})
