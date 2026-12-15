import { monthLabel, plural, utcMonth, type WalletEvent } from '@/shared/rewind-model'
import { Row } from '../ui'

// Jump straight to any loaded month, with how busy each one was.
export function MonthSheet({
  months,
  selected,
  events,
  onPick,
}: {
  months: string[]
  selected: string
  events: WalletEvent[]
  onPick: (month: string) => void
}) {
  return months.map((month) => {
    const inMonth = events.filter((event) => utcMonth(event.time) === month)
    const days = new Set(inMonth.map((event) => event.time.slice(0, 10))).size
    return (
      <Row
        key={month}
        icon="record"
        title={monthLabel(month)}
        caption={`${plural(inMonth.length, 'event')} · ${plural(days, 'active day')}`}
        trailing={month === selected ? 'check' : 'next'}
        onPress={() => onPick(month)}
      />
    )
  })
}
