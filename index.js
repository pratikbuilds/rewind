import './polyfill'
// Defines the background alert check, which Android can start with no screen.
import './features/rewind/alert-delivery'
import { registerWidgetTaskHandler } from 'react-native-android-widget'
import { widgetTask } from './features/rewind/widget/task'
import 'expo-router/entry'

// Draws the home-screen widget, which Android can ask for with no screen.
registerWidgetTaskHandler(widgetTask)
