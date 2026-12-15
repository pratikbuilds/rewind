import type { ReactNode } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { colors, Icon, ui } from '../ui'

// The frame every sheet opens in: a title, back and close, and a scrolling body.
// Partial sheets sit over the record and close when the backdrop is tapped.
export function Sheet({
  title,
  back,
  close,
  children,
  fullScreen,
}: {
  title: string
  back?: () => void
  close: () => void
  children: ReactNode
  fullScreen: boolean
}) {
  return (
    <Modal animationType="slide" transparent onRequestClose={back ?? close} statusBarTranslucent>
      <View style={styles.backdrop}>
        {!fullScreen && <Pressable style={StyleSheet.absoluteFill} onPress={close} accessible={false} />}
        <SafeAreaView
          edges={fullScreen ? ['top', 'bottom'] : ['bottom']}
          style={[styles.sheet, fullScreen && styles.full]}
        >
          <View style={styles.header}>
            {back && (
              <Pressable accessibilityLabel="Back" accessibilityRole="button" onPress={back} style={styles.iconButton}>
                <Icon name="back" />
              </Pressable>
            )}
            <Text numberOfLines={1} style={[styles.title, ui.heading]} accessibilityRole="header">
              {title}
            </Text>
            <Pressable accessibilityLabel="Close" accessibilityRole="button" onPress={close} style={styles.iconButton}>
              <Icon name="close" color={colors.mute} />
            </Pressable>
          </View>
          <ScrollView
            contentContainerStyle={[styles.content, fullScreen && { flexGrow: 1 }]}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0009' },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    maxHeight: '90%',
  },
  full: { flex: 1, maxHeight: '100%', borderWidth: 0, borderTopLeftRadius: 0, borderTopRightRadius: 0 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 4,
    gap: 10,
  },
  title: { flex: 1 },
  content: { padding: 20, paddingTop: 9, gap: 10 },
  iconButton: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
})
