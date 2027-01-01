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
| Top fade | Off | Messages fade out under the header. Not from Discord's iPhone app |
| Blur | Off | Blurs behind bars and sheets. Can lag on older phones |
| Keyboard fix | On | The header and message box stay in place while you type in full screen mode |
| Home bar | On | The iPhone's bar at the bottom, while the phone's own is hidden |
| Hide the bar, keep the space | Off | Hides the home bar but keeps the empty space under it. Shows up while Home bar is on |
| Still pictures | On | Avatars, server icons, emoji and stickers don't move |
| Paused GIFs | On | GIFs in chat don't play by themselves |
| Hide extras | On | Hides nameplates, profile effects, name effects, the quest bar and Super Reaction animations |

Sliders set the space at the bottom (0 to 60, iPhone is 34), how high the home bar sits (0 to 40, iPhone is 8) and an extra gap above the keyboard.

Keyboard fix and Home bar are for full screen mode (`policy_control`) on Android 10. Bouncy scrolling works on Android 10 with or without it. All three need Revenge loader 1.7.0 or newer and one restart. Their Android code is in `source/ioslook`.

The switches only change this phone. Your Discord account settings stay as they are.
