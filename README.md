# Discord Boost

A plugin for the Revenge Discord client on Android. It has Android compile all of Discord's Android code to machine code, and times Discord before and after so you can see the difference.

## Why it helps

A patched Discord runs from a copy of its apk in the app's cache folder. Android compiles such a copy only bit by bit, while the phone is idle and charging. Until then it checks and interprets that code again every time Discord opens. Apps can't compile their own code since Android 10, but the system's package service does it for an app that asks.

This doesn't change Discord's JavaScript, which is a large part of the app.

## Install

Settings → Revenge → Plugins → +, then paste:

```
https://raw.githubusercontent.com/jevciscool/systememoji/boost/
```

Restart Discord when it asks. Needs Revenge loader 1.7.0 or newer. Written for Android 10; newer versions may refuse, and the plugin says so.

## Use

1. Press **Test scrolling** and scroll a busy chat.
2. Press **Compile now**, wait, and restart Discord.
3. Press **Test scrolling** again in the same chat and compare.

**Undo** removes the compiled files. If Discord ever won't open properly, clear its cache (not its data) in Android's settings, which does the same. Custom Revenge themes may lose some colors while Discord is compiled, because Android can build the small methods they change into other code.

The Android code is in `source/discordboost`.
