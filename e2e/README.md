# Android release checks

Use a fresh install on an Android emulator with [Fake Wallet](https://github.com/solana-mobile/mobile-wallet-adapter/releases), or a phone with a compatible wallet. Test the APK downloaded from the release page with Metro stopped and no port forwarding.

1. Open Rewind. Play a sample moment and switch between the three alert previews. Check that the OS notification prompt has not appeared.
2. Choose **Connect and sign**, decline the message and close any wallet error card. Confirm the address has not been added as a signed-in account. Retry and approve. The account should appear as **Signed in**. Close and relaunch to verify restoration.
3. Use the empty account’s example action. Check that December shows a comparison against holding and both a best and a worst call. Rotate to a day, then tap Moments. The day number should disappear.
4. From a swap, set a price alert. Grant notification permission, return to Alerts and confirm the level persists on relaunch. Check that a denied permission still leaves the alert visible in the app.
5. Watch an active Mainnet address. Inspect a transaction, its chart and its explorer link. Confirm a slow or unavailable API offers a retry and example access.
6. Add the home-screen widget. Confirm the selected wallet matches and tapping the widget opens Rewind. Check the alert notification after a real crossing and verify the Jupiter link opens without submitting a transaction.
