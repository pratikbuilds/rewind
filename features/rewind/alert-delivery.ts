import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as BackgroundTask from 'expo-background-task'
import * as Notifications from 'expo-notifications'
import { AndroidImportance } from 'expo-notifications'
import * as TaskManager from 'expo-task-manager'
import { useEffect, useRef } from 'react'
import { AppState, Linking } from 'react-native'
import { alertTitle, metricLabel, settleAlerts, swapUrl, type Alert } from '@/shared/rewind-model'
import { checkSavedAlerts, useAlerts, useQuotes, watchedMints } from './data/alerts'

// How alerts reach the person: a check every minute while Rewind is open, a
// background check about every fifteen minutes when it is not, and a local
// notification either way. Nothing here needs a push service or an account.
const task = 'rewind-alert-check'
const channel = 'alerts'
const category = 'alert'
const swapAction = 'swap'
const permissionKey = ['rewind', 'notification-permission'] as const

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
})

// Android asks for permission against a channel, so it exists before anything else.
const ready = Promise.all([
  Notifications.setNotificationChannelAsync(channel, {
    name: 'Alerts',
    description: 'A price, liquidity or holder level you set was crossed.',
    importance: AndroidImportance.HIGH,
    lightColor: '#C9B6FF',
  }),
  Notifications.setNotificationCategoryAsync(category, [
    { identifier: swapAction, buttonTitle: 'Swap on Jupiter', options: { opensAppToForeground: true } },
  ]),
]).catch(() => undefined)

// One notification per alert. Announcing the same alert twice replaces the first.
async function announce(alert: Alert) {
  await ready
  const buy = alert.metric === 'price' && alert.direction === 'below'
  await Notifications.scheduleNotificationAsync({
    identifier: alert.id,
    content: {
      title: alertTitle(alert, 'is'),
      body: [`Now ${metricLabel(alert.metric, alert.firedValue)}`, alert.reason, 'Data by CoinGecko API']
        .filter(Boolean)
        .join(' · '),
      data: { alertId: alert.id, swap: swapUrl(alert.mint, buy) },
      categoryIdentifier: category,
      color: '#C9B6FF',
    },
    trigger: { channelId: channel },
  })
}

// Runs with no screen. Android starts it on its own schedule, at most every fifteen minutes.
TaskManager.defineTask(task, async () => {
  try {
    const { fired } = await checkSavedAlerts()
    await Promise.all(fired.map(announce))
    return BackgroundTask.BackgroundTaskResult.Success
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed
  }
})

// Whether notifications can be shown. Asking is left until the first alert is set.
export function useNotificationPermission() {
  const client = useQueryClient()
  const { data } = useQuery({ queryKey: permissionKey, queryFn: () => Notifications.getPermissionsAsync() })
  return {
    granted: data?.granted,
    // Android stops showing the prompt after it is declined. Only system settings can turn it on.
    blocked: !!data && !data.granted && !data.canAskAgain,
    ask: async () => {
      await ready
      const current = await Notifications.getPermissionsAsync()
      const next = current.granted || !current.canAskAgain ? current : await Notifications.requestPermissionsAsync()
      client.setQueryData(permissionKey, next)
      return next.granted
    },
  }
}

// Mounted once by the screen. Keeps the background check registered while
// anything is waiting, checks live figures while the app is open, and answers
// a tapped notification: the swap button goes to Jupiter, anything else opens the alert.
export function useAlertDelivery(openAlert: (alert: Alert) => void) {
  const { alerts, settled, replace, reload } = useAlerts()
  const mints = watchedMints(alerts)
  const watching = mints.length > 0
  const quotes = useQuotes(mints).data

  useEffect(() => {
    if (!settled || !quotes) return
    const { alerts: next, fired, changed } = settleAlerts(alerts, quotes.quotes, new Date().toISOString())
    if (!changed) return
    replace(next)
    for (const alert of fired) void announce(alert).catch(() => undefined)
  }, [alerts, quotes, replace, settled])

  useEffect(() => {
    const change = watching
      ? BackgroundTask.registerTaskAsync(task, { minimumInterval: 15 })
      : TaskManager.isTaskRegisteredAsync(task).then((on) =>
          on ? BackgroundTask.unregisterTaskAsync(task) : undefined,
        )
    void change.catch(() => undefined)
  }, [watching])

  // A background check writes to storage, not to this screen's cache.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => state === 'active' && reload())
    return () => subscription.remove()
  }, [reload])

  const response = Notifications.useLastNotificationResponse()
  const answered = useRef<string>(undefined)
  useEffect(() => {
    const data = response?.notification.request.content.data as { alertId?: string; swap?: string } | undefined
    if (!response || !data?.alertId) return
    const id = `${response.notification.request.identifier}:${response.actionIdentifier}:${response.notification.date}`
    if (answered.current === id) return
    const alert = alerts.find((item) => item.id === data.alertId)
    // The saved alerts may still be loading on a cold start. Wait for them.
    if (!alert && !settled) return
    answered.current = id
    Notifications.clearLastNotificationResponse()
    if (response.actionIdentifier === swapAction && data.swap) void Linking.openURL(data.swap).catch(() => undefined)
    else if (alert) openAlert(alert)
  }, [alerts, openAlert, response, settled])

  return { reached: alerts.filter((alert) => alert.firedAt).length }
}
