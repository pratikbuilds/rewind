'use no memo'
import { FlexWidget, ImageWidget, OverlapWidget, SvgWidget } from 'react-native-android-widget'
import { appLink, Empty, type WidgetProps } from './parts'

// This month's record on its own, with no card behind it. It gains grooves as the wallet trades.
export function VinylWidget({ snapshot, width, height }: WidgetProps) {
  if (!snapshot) return <Empty text="Open Rewind to choose a wallet." />
  const size = Math.floor(Math.min(width, height))
  return (
    <FlexWidget
      {...appLink(`month=${snapshot.month.month}`)}
      accessibilityLabel={`Your ${snapshot.month.name} record`}
      style={{ height: 'match_parent', width: 'match_parent', alignItems: 'center', justifyContent: 'center' }}
    >
      <OverlapWidget style={{ width: size, height: size }}>
        <ImageWidget image={require('../../../assets/images/rewind-vinyl.png')} imageWidth={size} imageHeight={size} />
        <SvgWidget svg={snapshot.vinyl} style={{ width: size, height: size }} />
      </OverlapWidget>
    </FlexWidget>
  )
}
