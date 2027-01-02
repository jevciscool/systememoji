# iOS Look

A plugin for the Revenge Discord client on Android. It uses the parts of Discord's own iPhone design that are already inside the Android app, and turns off the visuals that slow the app down.

## Install

Settings → Revenge → Plugins → +, then paste:

```
https://raw.githubusercontent.com/jevciscool/systememoji/ios-look/
```

Restart Discord afterwards. The first start takes longer while Revenge finds the right parts of Discord.

## Switches

| Switch | Starts | What it does |
| --- | --- | --- |
| iPhone taps | On | Rows turn gray and buttons spring back, with no ripple |
| iPhone headers | On | Centered titles and Discord's own back arrow |
| iPhone screen slide | On | A new screen pushes the old one aside |
| Bouncy scrolling | On | Lists stretch and spring back at the end, with no glow |
| iPhone scroll bar | On | Thin and round. Shows once you move a list |
| iPhone loading wheel | On | Spokes in place of Android's circle |
| iPhone vibrations | On | Stronger when you hold or pick something up, double when you drop it |
| Top fade | Off | Messages fade out under the header. Not from Discord's iPhone app |
| Blur | Off | Blurs behind bars and sheets. Can lag on older phones |
| Space for the status bar | On | Keeps Discord's header below it in full screen mode |
| Tap the top to scroll up | On | In full screen mode, a tap where the status bar is sends the list to its top |
| Keyboard fix | On | The header and message box stay in place while you type in full screen mode |
| Home bar | On | The iPhone's bar at the bottom, while the phone's own is hidden |
| Hide the bar, keep the space | Off | Hides the home bar but keeps the empty space under it. Shows up while Home bar is on |
| Still pictures | On | Avatars, server icons, emoji and stickers don't move |
| Paused GIFs | On | GIFs in chat don't play by themselves |
| Hide extras | On | Hides nameplates, profile effects, name effects, the quest bar and Super Reaction animations |

Sliders set the space at the top (0 to 70, iPhone 14 is 47), the space at the bottom (0 to 60, iPhone is 34), how high the home bar sits (0 to 40, iPhone is 8) and an extra gap above the keyboard.

Space for the status bar, Tap the top, Keyboard fix and Home bar are for full screen mode (`policy_control`) on Android 10. Bouncy scrolling and the scroll bar work on Android 10 with or without it. All of these need Revenge loader 1.7.0 or newer and one restart. Their Android code is in `source/ioslook`.

An open photo covers the whole screen: the chat behind it is hidden until you drag the photo or close it. If a photo still looks wrong, open one, wait two seconds, then use “Copy a report” at the bottom of Full screen mode. The report lists the kinds and sizes of what is on screen, with no text or pictures.

The switches only change this phone. Your Discord account settings stay as they are.
